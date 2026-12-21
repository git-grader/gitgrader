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

import org.gitgrader.configuration.SecurityProperties;
import org.gitgrader.security.RateLimiter;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.annotation.Order;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.http.HttpHeaders;
import org.springframework.security.web.AuthenticationEntryPoint;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.authentication.UsernamePasswordAuthenticationFilter;
import org.springframework.security.web.authentication.www.BasicAuthenticationFilter;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.security.web.csrf.CookieCsrfTokenRepository;
import org.springframework.security.web.header.writers.ReferrerPolicyHeaderWriter;

/**
 * Main security configuration.
 */
@Configuration(proxyBeanMethods = false)
@EnableWebSecurity
public class WebSecurityConfig {

	/** Where Spring Security's form login posts; the rate limit is applied to it. */
	private static final String LOGIN_PROCESSING_URL = "/login";

	/**
	 * One year, the framework's own default, stated because the rest of this class is
	 * explicit about every header it sends.
	 *
	 * <p>
	 * The subdomain and preload extensions are deliberately left off on every chain: this
	 * is a self-hostable application on a host whose neighbours the operator does not
	 * control, and pinning sibling subdomains - or the public preload list - is a
	 * decision for the domain's owner, not a default this package should make. The header
	 * itself is only ever sent on secure requests, so the plain-HTTP demo is unaffected.
	 */
	private static final long HSTS_MAX_AGE_SECONDS = 31_536_000L;

	private final SecurityProperties properties;

	private final RateLimiter rateLimiter;

	private final LoginAuditRecorder loginAuditRecorder;

	public WebSecurityConfig(SecurityProperties properties, RateLimiter rateLimiter,
			LoginAuditRecorder loginAuditRecorder) {
		this.properties = properties;
		this.rateLimiter = rateLimiter;
		this.loginAuditRecorder = loginAuditRecorder;
	}

	/**
	 * Issues the CSRF token as a cookie the SPA can read and accepts the plain cookie
	 * value back in a header.
	 * @param http the chain being built
	 * @return the same builder, with CSRF wired for single-page application clients
	 */
	private static HttpSecurity spaCsrf(HttpSecurity http) {
		return http
			.csrf((csrf) -> csrf.csrfTokenRepository(CookieCsrfTokenRepository.withHttpOnlyFalse())
				.csrfTokenRequestHandler(new SpaCsrfTokenRequestHandler()))
			.addFilterAfter(new CsrfCookieFilter(), BasicAuthenticationFilter.class);
	}

	/**
	 * The runner role's one endpoint, which authenticates a peer rather than a person.
	 *
	 * <p>
	 * Exists only where {@code grading.runner-api.enabled} is set, which is the container
	 * holding the Docker socket and nothing else. It carries no session and no user: the
	 * controller checks a shared secret in constant time and refuses anything else. Form
	 * login would be meaningless here, and leaving it on the default chain would have
	 * answered the web tier with a redirect to a sign-in page.
	 * @param http the chain being built
	 * @return the chain serving the runner API
	 * @throws Exception when the chain cannot be built
	 */
	@Bean
	@Order(-1)
	@ConditionalOnProperty(name = "grading.runner-api.enabled", havingValue = "true")
	public SecurityFilterChain runnerApiFilterChain(HttpSecurity http) throws Exception {
		http.securityMatcher("/internal/**")
			.authorizeHttpRequests((authz) -> authz.anyRequest().permitAll())
			// No browser reaches this: it is a service-to-service call on an internal
			// network, published on no host port, carrying a secret rather than a cookie.
			// There is no ambient authority for a forged request to borrow, and the one
			// client - RemoteGradingRunner - reads no cookie and can never know a CSRF
			// token, so a check here would 403 every grading run before its secret was
			// even looked at.
			.csrf((csrf) -> csrf.disable())
			.sessionManagement((session) -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS));
		return http.build();
	}

	@Bean
	@Order(0)
	public SecurityFilterChain resultFilterChain(HttpSecurity http) throws Exception {
		// /result/<token> is the page a single push points at and
		// /results/overview/<token>
		// is the page listing all of a student's graded work: the token in the address is
		// the only credential, so both pages must open without a session. A student has
		// no login - they registered an SSH key - and one that misses the plural page's
		// path
		// lands in the default chain, whose sign-in redirect they can never pass.
		spaCsrf(http).securityMatcher("/result/**", "/results/**")
			.authorizeHttpRequests((authz) -> authz.anyRequest().permitAll())
			// These pages are read-only - nothing on them accepts a POST - so CSRF
			// protection is deliberately not switched off here as it is on a form login
			// chain. Enabling it costs one filter on requests that already run at order
			// 0,
			// and it closes the door on a future state-changing endpoint under either
			// prefix inheriting a chain that would not have checked its token.
			.headers((headers) -> headers.xssProtection((xss) -> xss.disable())
				.contentSecurityPolicy((csp) -> csp.policyDirectives(this.properties.resultContentSecurityPolicy()))
				.contentTypeOptions((contentType) -> {
				}) // nosniff
				.referrerPolicy((referrer) -> referrer.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
				.frameOptions((frame) -> frame.deny())
				.httpStrictTransportSecurity(
						(hsts) -> hsts.includeSubDomains(false).preload(false).maxAgeInSeconds(HSTS_MAX_AGE_SECONDS))
				.addHeaderWriter(new org.springframework.security.web.header.writers.StaticHeadersWriter("X-Robots-Tag",
						"noindex, nofollow")));
		return http.build();
	}

	@Bean
	@Order(1)
	public SecurityFilterChain publicFilterChain(HttpSecurity http) throws Exception {
		// The shell and its assets are as public as the pages that need them:
		// registration
		// and a result link are both reached without signing in, and neither can render
		// if the bundle behind them is gated. The bundler emits to /assets, so listing
		// only /js and /css left every public route redirecting to the sign-in page.
		http.securityMatcher("/register/**", "/api/v1/registration/**", "/api/v1/results/**", "/api/v1/meta",
				"/index.html", "/assets/**", "/favicon.ico", "/apple-touch-icon.png", "/*.svg", "/*.png", "/css/**",
				"/js/**", "/images/**", "/actuator/health/**", "/actuator/info")
			.authorizeHttpRequests((authz) -> authz.anyRequest().permitAll());
		spaCsrf(http)
			// Registration is a JSON POST with a CSRF token, so a stale token here has to
			// read as 403 rather than as a redirect to a sign-in page the caller cannot
			// use.
			.exceptionHandling((exceptions) -> exceptions.accessDeniedHandler(new ProblemDetailAccessDeniedHandler()))
			.headers((headers) -> headers.xssProtection((xss) -> xss.disable())
				.contentSecurityPolicy((csp) -> csp.policyDirectives(this.properties.contentSecurityPolicy()))
				.contentTypeOptions((contentType) -> {
				})
				.referrerPolicy((referrer) -> referrer.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
				.frameOptions((frame) -> frame.deny())
				.httpStrictTransportSecurity(
						(hsts) -> hsts.includeSubDomains(false).preload(false).maxAgeInSeconds(HSTS_MAX_AGE_SECONDS)));
		return http.build();
	}

	@Bean
	@Order(2)
	public SecurityFilterChain apiFilterChain(HttpSecurity http) throws Exception {
		http.securityMatcher("/api/v1/**")
			.authorizeHttpRequests((authz) -> authz.anyRequest().authenticated())
			// Answer 401 rather than redirecting to the sign-in page. The SPA calls this
			// chain with fetch(), which follows a 302 transparently and would then parse
			// the HTML login page as JSON - turning "your session expired" into an
			// unreadable parse error.
			.exceptionHandling(
					(exceptions) -> exceptions.authenticationEntryPoint(new ProblemDetailAuthenticationEntryPoint())
						.accessDeniedHandler(new ProblemDetailAccessDeniedHandler()));
		spaCsrf(http).sessionManagement((session) -> session.sessionFixation((fixation) -> fixation.migrateSession()))
			.headers((headers) -> headers
				.contentSecurityPolicy((csp) -> csp.policyDirectives(this.properties.contentSecurityPolicy()))
				.contentTypeOptions((contentType) -> {
				}) // Defaults to nosniff
				.referrerPolicy((referrer) -> referrer.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
				.frameOptions((frame) -> frame.deny())
				.httpStrictTransportSecurity(
						(hsts) -> hsts.includeSubDomains(false).preload(false).maxAgeInSeconds(HSTS_MAX_AGE_SECONDS)));
		return http.build();
	}

	@Bean
	@Order(3)
	public SecurityFilterChain actuatorFilterChain(HttpSecurity http) throws Exception {
		// A 401 with no body is rendered by the container's error page, which this
		// application forwards into the SPA - so an unauthenticated scrape came back as a
		// redirect to the sign-in page with the challenge header attached to it. Writing
		// a
		// body keeps the response the one that was intended, and the header still tells a
		// scraper what to send.
		ProblemDetailAuthenticationEntryPoint unauthorized = new ProblemDetailAuthenticationEntryPoint();
		AuthenticationEntryPoint challenge = (request, response, exception) -> {
			response.setHeader(HttpHeaders.WWW_AUTHENTICATE, "Basic realm=\"GitGrader\", charset=\"UTF-8\"");
			unauthorized.commence(request, response, exception);
		};

		http.securityMatcher("/actuator/**").authorizeHttpRequests((authz) -> authz.anyRequest().hasRole("ADMIN"));
		spaCsrf(http).httpBasic((basic) -> basic.authenticationEntryPoint(challenge))
			// Basic auth is a second credential entry point next to the form login, so it
			// gets the same per-address attempt limit: without it, password guessing
			// against the actuator paths bypassed the login rate limit entirely. Placed
			// before the filter that authenticates, so a refused flood never reaches the
			// directory.
			.addFilterBefore(new ActuatorAuthRateLimitFilter(this.rateLimiter), BasicAuthenticationFilter.class)
			// Named explicitly, or an unauthenticated scrape is answered with a redirect
			// to the sign-in page: Prometheus follows it, stores an HTML page as the
			// metrics response, and never learns that credentials were wanted.
			.exceptionHandling((exceptions) -> exceptions.authenticationEntryPoint(challenge))
			.sessionManagement((session) -> session.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
			.headers((headers) -> headers.httpStrictTransportSecurity(
					(hsts) -> hsts.includeSubDomains(false).preload(false).maxAgeInSeconds(HSTS_MAX_AGE_SECONDS)));

		return http.build();
	}

	@Bean
	public SecurityFilterChain defaultFilterChain(HttpSecurity http) throws Exception {
		http.authorizeHttpRequests((authz) -> authz.anyRequest().authenticated())
			// Naming the page stops Spring Security generating one of its own, which it
			// serves at this same path and which would otherwise be the first thing
			// anyone signing in sees, unstyled and unbranded.
			.formLogin((form) -> form.loginPage(LOGIN_PROCESSING_URL)
				.permitAll()
				.successHandler(this.loginAuditRecorder.successHandler())
				.failureHandler(this.loginAuditRecorder.failureHandler()))
			.addFilterBefore(new LoginRateLimitFilter(this.rateLimiter, LOGIN_PROCESSING_URL),
					UsernamePasswordAuthenticationFilter.class)
			.logout((logout) -> logout.logoutUrl("/logout")
				.addLogoutHandler(this.loginAuditRecorder.logoutHandler())
				.invalidateHttpSession(true)
				.deleteCookies(this.properties.session().cookieName()))
			.sessionManagement((session) -> session.sessionFixation((fixation) -> fixation.migrateSession()));
		spaCsrf(http).headers((headers) -> headers
			.contentSecurityPolicy((csp) -> csp.policyDirectives(this.properties.contentSecurityPolicy()))
			.contentTypeOptions((contentType) -> {
			})
			.referrerPolicy((referrer) -> referrer.policy(ReferrerPolicyHeaderWriter.ReferrerPolicy.NO_REFERRER))
			.frameOptions((frame) -> frame.deny())
			.httpStrictTransportSecurity(
					(hsts) -> hsts.includeSubDomains(false).preload(false).maxAgeInSeconds(HSTS_MAX_AGE_SECONDS)));

		return http.build();
	}

}
