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
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.core.env.StandardEnvironment;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * Tests for {@link LocalAccountsConfig.LocalAccountsGuard}: local password accounts are a
 * convenience for the demo, and enabling them anywhere but a development or test profile
 * would leave this deployment holding credentials that its configured identity provider
 * should be the only authority for.
 *
 * <p>
 * The guard is an allow-list, so the tests run against a real environment rather than a
 * mocked one: what matters is exactly which profile activations satisfy it, including the
 * ones that used to slip through - no profile at all, or a differently named one.
 */
class LocalAccountsGuardTest {

	@Test
	@DisplayName("refuses local accounts in production")
	void throwsWhenEnabledInProduction() {
		SecurityProperties props = properties(true);
		StandardEnvironment env = new StandardEnvironment();
		env.setActiveProfiles("production");

		LocalAccountsConfig.LocalAccountsGuard guard = new LocalAccountsConfig.LocalAccountsGuard(props, env);

		assertThatThrownBy(guard::afterPropertiesSet).isInstanceOf(IllegalStateException.class)
			.hasMessageContaining("dev or test profile");
	}

	@Test
	@DisplayName("refuses local accounts when no profile is active, which is the hole the allow-list closes")
	void throwsWhenEnabledWithNoProfile() {
		SecurityProperties props = properties(true);
		StandardEnvironment env = new StandardEnvironment();

		LocalAccountsConfig.LocalAccountsGuard guard = new LocalAccountsConfig.LocalAccountsGuard(props, env);

		assertThatThrownBy(guard::afterPropertiesSet).isInstanceOf(IllegalStateException.class);
	}

	@Test
	@DisplayName("refuses local accounts under a profile that is not dev or test")
	void throwsWhenEnabledUnderAnUnknownProfile() {
		SecurityProperties props = properties(true);
		StandardEnvironment env = new StandardEnvironment();
		env.setActiveProfiles("prod");

		LocalAccountsConfig.LocalAccountsGuard guard = new LocalAccountsConfig.LocalAccountsGuard(props, env);

		assertThatThrownBy(guard::afterPropertiesSet).isInstanceOf(IllegalStateException.class);
	}

	@Test
	@DisplayName("passes in production when local accounts are disabled")
	void passesWhenDisabledInProduction() {
		SecurityProperties props = properties(false);
		StandardEnvironment env = new StandardEnvironment();
		env.setActiveProfiles("production");

		LocalAccountsConfig.LocalAccountsGuard guard = new LocalAccountsConfig.LocalAccountsGuard(props, env);

		assertThatCode(guard::afterPropertiesSet).doesNotThrowAnyException();
	}

	@Test
	@DisplayName("passes under the dev profile when local accounts are enabled")
	void passesWhenEnabledInDevelopment() {
		SecurityProperties props = properties(true);
		StandardEnvironment env = new StandardEnvironment();
		env.setActiveProfiles("dev");

		LocalAccountsConfig.LocalAccountsGuard guard = new LocalAccountsConfig.LocalAccountsGuard(props, env);

		assertThatCode(guard::afterPropertiesSet).doesNotThrowAnyException();
	}

	@Test
	@DisplayName("passes under the test profile when local accounts are enabled")
	void passesWhenEnabledInTest() {
		SecurityProperties props = properties(true);
		StandardEnvironment env = new StandardEnvironment();
		env.setActiveProfiles("test");

		LocalAccountsConfig.LocalAccountsGuard guard = new LocalAccountsConfig.LocalAccountsGuard(props, env);

		assertThatCode(guard::afterPropertiesSet).doesNotThrowAnyException();
	}

	private static SecurityProperties properties(boolean localAccountsEnabled) {
		SecurityProperties.LocalAccounts localAccounts = new SecurityProperties.LocalAccounts(localAccountsEnabled,
				List.of());
		return new SecurityProperties(null, localAccounts, null, null, "csp", "rcsp");
	}

}
