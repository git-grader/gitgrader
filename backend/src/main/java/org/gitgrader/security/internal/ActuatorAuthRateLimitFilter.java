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

import java.io.IOException;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import org.gitgrader.security.ClientAddress;
import org.gitgrader.security.RateLimiter;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * Bounds HTTP Basic credential attempts against the actuator chain.
 *
 * <p>
 * The actuator endpoints that require a role authenticate with HTTP Basic, and
 * {@link LoginRateLimitFilter} only ever matched the form-login POST. Without this filter
 * the sign-in limit covered one of the two credential entry points: an unauthenticated
 * caller could guess instructor and administrator passwords against any
 * {@code /actuator/**} path at unlimited rate, and with LDAP enabled every attempt also
 * cost a directory search and bind.
 *
 * <p>
 * Only requests that actually present Basic credentials are counted. A request without
 * them is challenged immediately and consumes nothing, so an attacker cannot drain a
 * bucket to lock a legitimate administrator (or a Prometheus scraper) out of the
 * endpoint. The attempts share the form-login bucket rather than getting a fresh one of
 * their own: both are credential attempts from the same address, and two buckets would
 * double the total allowance one address may spend per minute.
 */
class ActuatorAuthRateLimitFilter extends OncePerRequestFilter {

	private static final String BASIC_PREFIX = "Basic";

	private final RateLimiter rateLimiter;

	ActuatorAuthRateLimitFilter(RateLimiter rateLimiter) {
		this.rateLimiter = rateLimiter;
	}

	@Override
	protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
			throws ServletException, IOException {
		String authorization = request.getHeader(HttpHeaders.AUTHORIZATION);
		boolean presentsCredentials = authorization != null
				&& authorization.regionMatches(true, 0, BASIC_PREFIX, 0, BASIC_PREFIX.length());
		if (presentsCredentials && !this.rateLimiter.tryConsumeLoginPerIp(ClientAddress.of(request))) {
			response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
			return;
		}
		filterChain.doFilter(request, response);
	}

}
