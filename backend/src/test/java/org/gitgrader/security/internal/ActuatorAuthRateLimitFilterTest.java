/*
 * Copyright the GitGrader contributors.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     https://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

package org.gitgrader.security.internal;

import java.time.Duration;
import java.util.Locale;

import org.gitgrader.audit.AuditProperties;
import org.gitgrader.audit.ClientAddressHasher;
import org.gitgrader.configuration.SecurityProperties;
import org.gitgrader.security.RateLimiter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * Tests that the actuator chain's HTTP Basic entry point is counted like the form
 * login's: a credential attempt from one address, whether it presents itself as a sign-in
 * POST or as Basic credentials on a metrics scrape.
 */
class ActuatorAuthRateLimitFilterTest {

	private static final int ALLOWED_PER_MINUTE = 3;

	private ActuatorAuthRateLimitFilter filter;

	@BeforeEach
	void setUp() {
		ClientAddressHasher hasher = new ClientAddressHasher(new AuditProperties("secret-key", Duration.ofDays(1)));
		SecurityProperties.RateLimits limits = new SecurityProperties.RateLimits(5, 200, 60, ALLOWED_PER_MINUTE, 30, 20,
				60, Duration.ofMinutes(15));
		SecurityProperties properties = new SecurityProperties(null, null, limits, null, "csp", "rcsp");
		this.filter = new ActuatorAuthRateLimitFilter(new RateLimiter(hasher, properties));
	}

	@Test
	@DisplayName("stops password guessing once the allowance is spent")
	void refusesFurtherCredentialAttemptsFromTheSameAddress() throws Exception {
		for (int attempt = 0; attempt < ALLOWED_PER_MINUTE; attempt++) {
			assertThat(attempt("203.0.113.7", "Basic dXNlcjpwYXNz")).isEqualTo(HttpStatus.OK.value());
		}

		assertThat(attempt("203.0.113.7", "Basic dXNlcjpwYXNz")).isEqualTo(HttpStatus.TOO_MANY_REQUESTS.value());
	}

	@Test
	@DisplayName("counts the scheme case-insensitively, because HTTP says it is case-insensitive")
	void recognisesTheSchemeInAnyCase() throws Exception {
		for (int attempt = 0; attempt < ALLOWED_PER_MINUTE; attempt++) {
			assertThat(attempt("203.0.113.7", "basic dXNlcjpwYXNz".toLowerCase(Locale.ROOT)))
				.isEqualTo(HttpStatus.OK.value());
		}

		assertThat(attempt("203.0.113.7", "BASIC dXNlcjpwYXNz")).isEqualTo(HttpStatus.TOO_MANY_REQUESTS.value());
	}

	@Test
	@DisplayName("does not drain the allowance on requests that present no credentials")
	void ignoresRequestsWithoutCredentials() throws Exception {
		// An unauthenticated scrape is challenged immediately and costs nothing, so an
		// attacker cannot spend a legitimate administrator's allowance by hammering the
		// endpoint without credentials.
		for (int attempt = 0; attempt < ALLOWED_PER_MINUTE * 3; attempt++) {
			MockHttpServletResponse response = new MockHttpServletResponse();
			this.filter.doFilter(request("203.0.113.7", null), response, new MockFilterChain());
			assertThat(response.getStatus()).isEqualTo(HttpStatus.OK.value());
		}

		// The allowance is still whole.
		assertThat(attempt("203.0.113.7", "Basic dXNlcjpwYXNz")).isEqualTo(HttpStatus.OK.value());
	}

	@Test
	@DisplayName("does not hand out a fresh allowance to a caller that rewrites its forwarded-for header")
	void refusesAttemptsThatRotateTheForwardedForHeader() throws Exception {
		for (int attempt = 0; attempt < ALLOWED_PER_MINUTE; attempt++) {
			assertThat(attemptWithForwardedFor("198.51.100." + attempt, "Basic dXNlcjpwYXNz"))
				.isEqualTo(HttpStatus.OK.value());
		}

		assertThat(attemptWithForwardedFor("198.51.100.240", "Basic dXNlcjpwYXNz"))
			.isEqualTo(HttpStatus.TOO_MANY_REQUESTS.value());
	}

	@Test
	@DisplayName("counts genuinely different callers separately")
	void countsDistinctCallersSeparately() throws Exception {
		for (int attempt = 0; attempt < ALLOWED_PER_MINUTE; attempt++) {
			assertThat(attempt("203.0.113.7", "Basic dXNlcjpwYXNz")).isEqualTo(HttpStatus.OK.value());
		}

		assertThat(attempt("203.0.113.99", "Basic dXNlcjpwYXNz")).isEqualTo(HttpStatus.OK.value());
	}

	@Test
	@DisplayName("shares the bucket with the form login, so one address gets one allowance in total")
	void sharesTheAllowanceWithFormLogin() throws Exception {
		ClientAddressHasher hasher = new ClientAddressHasher(new AuditProperties("secret-key", Duration.ofDays(1)));
		SecurityProperties.RateLimits limits = new SecurityProperties.RateLimits(5, 200, 60, ALLOWED_PER_MINUTE, 30, 20,
				60, Duration.ofMinutes(15));
		SecurityProperties properties = new SecurityProperties(null, null, limits, null, "csp", "rcsp");
		RateLimiter shared = new RateLimiter(hasher, properties);
		LoginRateLimitFilter login = new LoginRateLimitFilter(shared, "/login");
		ActuatorAuthRateLimitFilter actuator = new ActuatorAuthRateLimitFilter(shared);

		MockHttpServletRequest loginRequest = new MockHttpServletRequest();
		loginRequest.setMethod("POST");
		loginRequest.setServletPath("/login");
		loginRequest.setRemoteAddr("203.0.113.7");
		for (int attempt = 0; attempt < ALLOWED_PER_MINUTE; attempt++) {
			MockHttpServletResponse response = new MockHttpServletResponse();
			login.doFilter(loginRequest, response, new MockFilterChain());
			assertThat(response.getStatus()).isEqualTo(HttpStatus.OK.value());
		}

		// The login allowance is spent; the actuator entry point must not hand out a
		// second one to the same address.
		assertThat(attemptVia(actuator, "203.0.113.7", "Basic dXNlcjpwYXNz"))
			.isEqualTo(HttpStatus.TOO_MANY_REQUESTS.value());
	}

	private int attempt(String remoteAddress, String authorization) throws Exception {
		return attemptVia(this.filter, remoteAddress, authorization);
	}

	private int attemptWithForwardedFor(String forwardedFor, String authorization) throws Exception {
		MockHttpServletRequest request = request("203.0.113.7", authorization);
		request.addHeader("X-Forwarded-For", forwardedFor.toLowerCase(Locale.ROOT));
		MockHttpServletResponse response = new MockHttpServletResponse();
		this.filter.doFilter(request, response, new MockFilterChain());
		return response.getStatus();
	}

	private static int attemptVia(ActuatorAuthRateLimitFilter filter, String remoteAddress, String authorization)
			throws Exception {
		MockHttpServletResponse response = new MockHttpServletResponse();
		filter.doFilter(request(remoteAddress, authorization), response, new MockFilterChain());
		return response.getStatus();
	}

	private static MockHttpServletRequest request(String remoteAddress, String authorization) {
		MockHttpServletRequest request = new MockHttpServletRequest();
		request.setMethod("GET");
		request.setServletPath("/actuator/prometheus");
		request.setRemoteAddr(remoteAddress);
		if (authorization != null) {
			request.addHeader(HttpHeaders.AUTHORIZATION, authorization);
		}
		return request;
	}

}
