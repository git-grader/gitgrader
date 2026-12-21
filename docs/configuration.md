# Configuration reference

Environment variables override external `/config/application.yaml`, which
overrides packaged defaults. The product properties below are exhaustive for
`app`, `git`, `grading`, `storage`, `security`, and `audit`; common framework
keys are listed in the second table. A dash in the environment column means the
key has no environment-variable mapping and can only be set in YAML.

| YAML path | Environment variable | Default | Purpose |
| --- | --- | --- | --- |
| `app.name` | `APP_NAME` | `GitGrader` | Application name. |
| `app.public-url` | `APP_PUBLIC_URL` | `http://localhost:8080` | Public base URL; every result link is built from it. Must be `https://`, loopback excepted, because that link is the credential for a student's marks — and the refusal is an allow-list: plain HTTP is accepted only on loopback or under the `dev`/`test` profile, so a jar started with no profile (or one called `prod`) is refused too. |
| `app.support-email` | `APP_SUPPORT_EMAIL` | `support@example.org` | Support address. |
| `app.organization-name` | `APP_ORGANIZATION_NAME` | `Example Organization` | Displayed organization label. |
| `app.documentation-url` | `APP_DOCUMENTATION_URL` | GitHub project URL | Documentation link. |
| `app.default-timezone` | `APP_DEFAULT_TIMEZONE` | `UTC` | Default zone. |
| `app.data-directory` | `APP_DATA_DIRECTORY` | `/data` | General data root. |
| `app.registration.enabled` | `APP_REGISTRATION_ENABLED` | `true` | Allow student registration. |
| `app.registration.require-instructor-verification` | `APP_REQUIRE_INSTRUCTOR_VERIFICATION` | `false` | Require instructor verification. |
| `app.registration.max-keys-per-student` | `APP_MAX_KEYS_PER_STUDENT` | `5` | Registered-key cap. |
| `app.result-tokens.entropy-bits` | `APP_RESULT_TOKEN_ENTROPY_BITS` | `256` | Token entropy; minimum 128. |
| `app.result-tokens.time-to-live` | `APP_RESULT_TOKEN_TTL` | `P180D` | Token lifetime. |
| `app.result-tokens.prefix-length` | — | `8` | Stored support-prefix length. |
| `git.enabled` | `GIT_ENABLED` | `true` | Start SSH endpoint. |
| `git.ssh-host` / `git.ssh-port` | `GIT_SSH_HOST` / `GIT_SSH_PORT` | `localhost` / `2222` | Advertised clone endpoint. Generated scp-style clone commands apply non-default ports with Git's `core.sshCommand`, since the URL syntax has no port field. |
| `git.listen-address` / `git.listen-port` | `GIT_LISTEN_ADDRESS` / `GIT_LISTEN_PORT` | `0.0.0.0` / `2222` | SSH bind endpoint. |
| `git.ssh-user` | `GIT_SSH_USER` | `git` | Fixed clone user. |
| `git.host-key-path` | `GIT_HOST_KEY_PATH` | `/data/git/ssh/hostkey.ser` | Persistent SSH host key. |
| `git.repository-directory` | `GIT_REPOSITORY_DIRECTORY` | `/data/git/repositories` | Bare repository root. |
| `git.max-push-size` / `git.max-file-size` / `git.max-file-count` | `GIT_MAX_PUSH_SIZE` / `GIT_MAX_FILE_SIZE` / `GIT_MAX_FILE_COUNT` | `50MB` / `10MB` / `2000` | Push admission limits. |
| `git.require-signed-commits` | `GIT_REQUIRE_SIGNED_COMMITS` | `true` | Reject unsigned commits. |
| `git.idle-timeout` | — | `10m` | SSH idle timeout. |
| `git.allowed-key-types` | — | packaged list | Accepted OpenSSH key blob types. |
| `grading.max-parallel-jobs` | `GRADING_MAX_PARALLEL_JOBS` | `2` | Worker concurrency. |
| `grading.default-timeout` | `GRADING_DEFAULT_TIMEOUT` | `120s` | Run time limit. |
| `grading.default-memory-limit` / `default-cpu-limit` / `default-pid-limit` | `GRADING_DEFAULT_MEMORY_LIMIT` / `GRADING_DEFAULT_CPU_LIMIT` / `GRADING_DEFAULT_PID_LIMIT` | `512MB` / `1.0` / `256` | Default resource limits. |
| `grading.network-enabled` | `GRADING_NETWORK_ENABLED` | `false` | Permit runner network access. |
| `grading.log-size-limit` | `GRADING_LOG_SIZE_LIMIT` | `1MB` | Captured log limit. |
| `grading.retain-workspaces` | `GRADING_RETAIN_WORKSPACES` | `false` | Retain workspaces for diagnosis. |
| `grading.runner` | `GRADING_RUNNER` | `docker` | Where sandboxes come from. `remote` asks the runner service and builds no Docker client at all; the shipped Compose file sets it on the application. Leave it at `docker` only where the process may safely hold the Docker socket (local development). |
| `grading.runner-api.enabled` | `GRADING_RUNNER_API_ENABLED` | `false` | Serve the grading API. This is what makes a container the runner, and it is the only one given the Docker socket. |
| `grading.runner-api.url` | `GRADING_RUNNER_API_URL` | empty | Where the application reaches the runner. Required when `grading.runner` is `remote`; startup fails without it. |
| `grading.runner-api.secret` | `GRADING_RUNNER_API_SECRET` | empty | Shared secret both sides present and check, compared in constant time. Required on either side; a runner without one would accept a run from anything that reached it, so it refuses to start. |
| `grading.runner-api.connect-timeout` | `GRADING_RUNNER_API_CONNECT_TIMEOUT` | `10s` | How long the web tier waits to reach the runner at all. |
| `grading.runner-api.response-margin` | `GRADING_RUNNER_API_RESPONSE_MARGIN` | `30s` | Added to a run's own timeout before the web tier gives up waiting, so a sandbox that finishes at its limit still returns its result rather than being abandoned mid-run. |
| `grading.queue.enabled` | `GRADING_QUEUE_ENABLED` | `true` | Claim jobs from the queue. The runner sets this to `false`: it serves sandboxes rather than deciding what to grade. |
| `grading.docker.host` | `GRADING_DOCKER_HOST` | `unix:///var/run/docker.sock` | Docker API endpoint, read by whichever process holds the socket — the runner service. |
| `grading.docker.workspace-mount-root` | `GRADING_DOCKER_WORKSPACE_MOUNT_ROOT` | empty | Host-visible workspace root. |
| `grading.docker.tests-mount-root` | `GRADING_DOCKER_TESTS_MOUNT_ROOT` | empty | Host-visible hidden-test root. Required whenever the application itself runs in a container: the Docker daemon resolves sandbox mounts on the host, so leaving this empty passes the application's own path through, the daemon creates it empty rather than failing, and every submission is graded against no tests and scored zero. |
| `grading.docker.user` | `GRADING_DOCKER_USER` | `65534:65534` | Sandbox UID:GID. |
| `grading.docker.pull-timeout` | — | `5m` | Image-pull timeout. |
| `grading.docker.shim-mount-path` | `GRADING_DOCKER_SHIM_MOUNT_PATH` | empty | Host path of the grading-runtime shim, bound into both shimmed containers. Only needed when the shim is not baked into the runtime image; the shipped Node images have it at `/opt/gitgrader-shim`. Leaving it empty leaves the mount to the image. |
| `grading.docker.read-only-root-filesystem` / `tmpfs-size` / `drop-all-capabilities` / `no-new-privileges` | — | `true` / `64MB` / `true` / `true` | Docker hardening defaults. |
| `grading.queue.poll-interval` / `claim-timeout` / `max-attempts` / `retry-backoff` | — | `2s` / `15m` / `3` / `30s` | Database queue operation. |
| `grading.queue.max-pending-per-student-per-course` / `max-pending-per-course` / `max-pending-global` | `GRADING_QUEUE_MAX_PENDING_STUDENT` / `GRADING_QUEUE_MAX_PENDING_COURSE` / `GRADING_QUEUE_MAX_PENDING_GLOBAL` | `3` / `500` / `1000` | Ceilings on unstarted grading work. Coalescing already keeps a student to one queued run per assignment, so these are safety nets. |
| `grading.queue.drain-timeout` | `GRADING_QUEUE_DRAIN_TIMEOUT` | `30s` | How long shutdown waits for a running sandbox before returning its job to the queue. Must stay below `spring.lifecycle.timeout-per-shutdown-phase`, which must stay below the container runtime's stop grace period. |
| `storage.repositories-directory` / `templates-directory` / `tests-directory` / `artifacts-directory` / `temp-directory` | `STORAGE_REPOSITORIES_DIRECTORY` / `STORAGE_TEMPLATES_DIRECTORY` / `STORAGE_TESTS_DIRECTORY` / `STORAGE_ARTIFACTS_DIRECTORY` / `STORAGE_TEMP_DIRECTORY` | `/data/git/repositories` / `/data/templates` / `/data/tests` / `/data/artifacts` / `/data/tmp` | Persistent data locations. The shipped Compose deployment overrides `STORAGE_TEMP_DIRECTORY` to `/data/grading`: its two constraints are that the root filesystem is read-only, so the directory must sit inside a mounted volume, and the runner translates a workspace path by appending only the directory's name to `GRADING_DOCKER_WORKSPACE_MOUNT_ROOT`, so it must be a direct child of that volume. The packaged `/data/tmp` satisfies neither, which is why compose.yaml sets the override and a jar deployment on a read-only root must set it too. |
| `security.ldap.enabled` | `SECURITY_LDAP_ENABLED` | `false` | Authenticate instructors and administrators against a directory. With this off and local accounts off, nothing can sign in. |
| `security.ldap.url` | `SECURITY_LDAP_URL` | `ldap://localhost:389` | Directory endpoint. `ldaps://` is required wherever LDAP is enabled, except under the `dev`/`test` profile: the instructor password and the manager bind credentials cross this connection. |
| `security.ldap.base-dn` | `SECURITY_LDAP_BASE_DN` | empty | Root the searches below are relative to. |
| `security.ldap.manager-dn` / `manager-password` | `SECURITY_LDAP_MANAGER_DN` / `SECURITY_LDAP_MANAGER_PASSWORD` | empty / empty | Account used to search the directory. Treat the password as a secret; give the account read access and nothing more. |
| `security.ldap.user-search-base` / `user-search-filter` | `SECURITY_LDAP_USER_SEARCH_BASE` / `SECURITY_LDAP_USER_SEARCH_FILTER` | `ou=people` / `(uid={0})` | Where and how a sign-in name is resolved; `{0}` is the submitted name. |
| `security.ldap.group-search-base` / `group-search-filter` | `SECURITY_LDAP_GROUP_SEARCH_BASE` / `SECURITY_LDAP_GROUP_SEARCH_FILTER` | `ou=groups` / `(member={0})` | Where and how the groups of a resolved user are found; `{0}` is their DN. |
| `security.ldap.instructor-group` / `admin-group` | `SECURITY_LDAP_INSTRUCTOR_GROUP` / `SECURITY_LDAP_ADMIN_GROUP` | `gitgrader-instructors` / `gitgrader-admins` | Group names granting each role. Membership of neither means a valid directory account still cannot sign in. |
| `security.ldap.referral` | — | `follow` | How directory referrals are handled. |
| `security.local-accounts.enabled` | `SECURITY_LOCAL_ACCOUNTS_ENABLED` | `false` | Development accounts; allowed only under the `dev` or `test` profile, refused everywhere else — including a start with no profile at all. |
| `security.local-accounts.accounts[].username` / `password` / `display-name` / `roles` | `SECURITY_LOCAL_ACCOUNTS_ACCOUNTS_0_USERNAME` and the matching `_PASSWORD`, `_DISPLAY_NAME`, `_ROLES` per index | none | The accounts created in memory when the above is on: a login name, a plain-text password, a name for the UI, and granted roles without the `ROLE_` prefix. Development only; nothing here reaches a database. |
| `security.rate-limits.*` | `SECURITY_RATE_REGISTRATION_IP`, `SECURITY_RATE_REGISTRATION_GLOBAL`, `SECURITY_RATE_RESULT_IP`, `SECURITY_RATE_LOGIN_IP`, `SECURITY_RATE_SSH_IP` | `5`, `200`, `60`, `10`, `30` | Per-address abuse limits, held in memory. They reset on restart and are counted per instance. Block duration is `15m`. |
| `security.rate-limits.submissions-per-hour-per-assignment` / `submissions-per-hour-per-student` | `SECURITY_RATE_SUBMISSIONS_ASSIGNMENT` / `SECURITY_RATE_SUBMISSIONS_STUDENT` | `20` / `60` | Rolling hourly push allowances. Counted in the database, so unlike the limits above they survive a restart and hold across instances. Exceeding one refuses the push with an explanation on the Git side band. |
| `security.session.timeout` / `cookie-name` / `secure-cookie` | `SECURITY_SESSION_TIMEOUT` / `SECURITY_SESSION_COOKIE_NAME` / `SECURITY_SESSION_SECURE_COOKIE` | `8h` / `GITGRADER_SESSION` / `true` | Session behavior. The session cookie's `SameSite` attribute is fixed at `Lax` (`server.servlet.session.cookie.same-site`) and has no environment mapping. |
| `security.content-security-policy` | — | `default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; connect-src 'self'; form-action 'self'` | CSP sent with the application shell. Loosen only deliberately; the SPA is served from the same origin as the API. The default lives in `SecurityProperties.java`; there is no packaged-YAML value to look at instead. |
| `security.result-content-security-policy` | — | `default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'` | Stricter CSP sent with the public result page, which is reachable without signing in. Same location as the policy above. |
| `audit.ip-hash-key` | `AUDIT_IP_HASH_KEY` | empty | HMAC key for client-address hashes in audit records. Leaving it empty generates a fresh key at every startup, which is safe but makes address hashes incomparable across restarts, so an address cannot be followed through one. Set a long random value and treat it as a secret; changing it invalidates correlation with existing records. |
| `audit.retention` | `AUDIT_RETENTION` | `P365D` | How long audit events are retained. |

| Framework YAML path | Environment variable | Default |
| --- | --- | --- |
| `spring.datasource.url/username/password` | `SPRING_DATASOURCE_URL`, `SPRING_DATASOURCE_USERNAME`, `SPRING_DATASOURCE_PASSWORD` | localhost PostgreSQL / `gitgrader` / `gitgrader` |
| `spring.datasource.hikari.maximum-pool-size` | `DB_POOL_SIZE` | `10` |
| `spring.lifecycle.timeout-per-shutdown-phase` | `SPRING_SHUTDOWN_PHASE_TIMEOUT` | `60s` |
| `server.port` | `SERVER_PORT` | `8080` |
| `server.forward-headers-strategy` | `SERVER_FORWARD_HEADERS_STRATEGY` | `none` |
| `springdoc.swagger-ui.enabled` | `SPRINGDOC_UI_ENABLED` | `true`, production `false` |
| `logging.level.org.gitgrader` | `LOG_LEVEL_GITGRADER` | `INFO` |

The `dev` profile moves data under `./target/data`, enables local accounts,
disables secure cookies, exposes all Actuator endpoints, and uses one grader.
The `production` profile disables local accounts, forces secure cookies, limits
Actuator exposure to health/info/prometheus, and disables Swagger UI by default.
