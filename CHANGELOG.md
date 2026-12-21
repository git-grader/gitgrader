# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Implemented

- `audit.retention` (default `P365D`) is now enforced. A daily scheduled job
  deletes audit events older than the configured period. Retention must be a
  positive duration; a zero or absent value logs a warning and skips the purge.
  A purge failure is caught and logged rather than halting the scheduler.

### Added

- A Java 27 grading runtime (`java-27`) alongside the Node.js and Python ones. The
  Temurin 27 JDK image bakes the shared Java grading shim and the JUnit console
  launcher, so Java assignments run shimmed in two containers that share only a
  Unix socket, and the runtime's own build runs the shim's self-test as the gate.
- Java and Python string-utils example assignments
  (`examples/assignments/assignment-02-string-utils-java` and
  `assignment-03-string-utils-python`) mirroring the Node one: same ten hidden
  checks, complete and partial-70 reference solutions, and a template per
  language. `examples/verify-example.sh` now grades all three languages through
  the real two-container shimmed path and rejects anything but 10/10 and 7/10.
- Real-Docker integration tests for the Java and Python runtimes
  (`DockerGradingRunnerJavaIT`, `DockerGradingRunnerPythonIT`), which grade a
  known solution through the actual runner against the locally built images and
  skip when the images are absent, as in CI.
- A baked TAP runner for Python hidden suites (`python-shim/tap_runner.py`). The
  Python runtime's `test_command` now runs hidden suites through it, because
  pytest-tap's `--tap-stream` emits `ok N <nodeid>` without the `- ` separator
  the grading TAP parser requires. `pytest-tap`/`tap.py` are no longer installed
  in the image.
- Instructors can now browse the files of a graded submission. The submission
  view gains a file explorer that lists every directory and file the submission
  contained, with lazy loading of directory contents to keep the initial page
  fast even for deep or broad trees.
- The instructor workspace now shows the git clone URL for assignment repositories:
  a Clone URL column on the assignments list (pattern with `<student>` as the
  placeholder), a Student repositories section on the assignment detail page, the
  full per-assignment clone command on the student detail page, and the repository
  path plus clone URL on the submission detail page. Addresses are built from the
  SSH host, port and user advertised by `/api/v1/meta` (which now also exposes
  `sshUser`), so no fork has to patch a host into the UI; a non-default port is
  spelled out in the clone command.
- Every security chain now sends `Strict-Transport-Security` on secure requests —
  one year, without the `includeSubDomains` or `preload` extensions, which belong
  to the domain's owner rather than to a default this service picks. The header is
  only ever sent when the request itself is secure, so the plain-HTTP demo is
  unaffected; behind a TLS-terminating proxy it arrives once
  `server.forward-headers-strategy` makes the container see the real scheme.
- HTTP Basic credentials presented to the actuator endpoints are now rate limited.
  They were the one credential entry point without a limit: the sign-in filter only
  ever matched the form-login POST, so password guessing against any `/actuator/**`
  path ran at unlimited rate — and with LDAP enabled, every attempt also cost a
  directory search and bind. The attempts share the sign-in allowance per address,
  and requests that present no credentials are not counted, so a flood cannot drain
  a legitimate administrator's bucket.

### Fixed

- A shimmed run whose workspace `src/` holds several modules (or none) with no
  `SOLUTION_PATH` set is now refused before any container starts and is recorded
  as an infrastructure error naming the files. Previously the sandbox exited at
  once and the suite waited out its connect deadline on a socket that never
  appeared, so the submission surfaced as a graded run full of connection errors
  rather than a diagnosable infrastructure failure.
- The Java runtimes' hidden-suite command no longer relies on a `--tap` flag the
  JUnit console launcher never had: the suite compiles against the baked console
  jar and shim and runs the baked `TapRunner`, which emits `ok N - <name>` lines
  and now exits non-zero when any test fails, like the Node and Python reporters.
  The Java sandbox shim command is `java -cp /opt/gitgrader-shim Server` (the
  compiled classes live in that directory; `java /opt/gitgrader-shim/Server`
  cannot load a main class).
- Pin the `swagger-ui` webjar to 5.34.1, ahead of springdoc, which manages 5.32.14.
  That version's bundled DOMPurify 3.4.13 carried CVE-2026-116803 and CVE-2026-116804
  (10.0 each); both are fixed only in 3.4.17, and 5.34.1 is the first webjar built
  against it. The interactive OpenAPI docs page is the one place untrusted input is
  rendered client-side, so the vulnerable jar was served by the shipped image.
- Queue shutdown no longer aborts when a student pushed again while their previous job was
  held by a worker. Returning the held job collided with the newer pending job on the
  one-pending-per-assignment index and rolled back the whole requeue, so every job that
  worker held stayed claimed until its lease expired. The older job is now withdrawn and
  the newer submission is graded.
- Compose forwarded three settings `docs/configuration.md` documents with environment
  mappings but never passed to a container: `APP_DATA_DIRECTORY`,
  `GRADING_RETAIN_WORKSPACES` and `GRADING_DOCKER_SHIM_MOUNT_PATH`. An operator who set
  any of them in `.env` got a silently ignored value — the same failure mode as the LDAP
  block this file's own comment says was fixed once before. The shim mount path reaches
  the runner service, which is the one that builds the sandbox containers.
- Suspending a student and revoking one of their SSH keys no longer collect the required
  reason through `window.prompt`, which is not implemented in every browser — on those
  the button did nothing at all, with no message. Both now open a dialog in the
  application's own chrome, pre-filled, refusing an empty reason.
- `compose.ldap-admin.yaml` hard-coded `LDAP_SERVER` while `docs/installation.md` told
  operators to point it at their own directory. It is now an interpolation with the
  development directory as its default, so the documented step works.
- `scripts/install.sh` generated only the runner API secret and said nothing about the
  database passwords, which keep the published `change-me-before-production` value
  because Compose refuses empty ones rather than that one. It now warns plainly while
  the placeholder is still in place, and the installation checklist no longer calls
  them "generated". They are still not generated automatically: PostgreSQL applies
  `POSTGRES_PASSWORD` only when it first initialises the data directory, so writing a
  fresh value into the `.env` of an instance that already has a volume would lock the
  application out of its own database.
- The refusal log line for an unauthorized SSH repository request no longer echoes the
  client's raw command line: SLF4J does not strip line breaks, so an authenticated
  student could forge log lines with a path containing CR or LF. Both interpolated
  values are now rendered onto a single line. The refusal itself is unchanged.

### Changed

- Remove the unused brand palette `frontend/src/assets/brand/colors.json`. It had no
  importer and had already drifted from the values `theme.ts` ships (canvas, accent
  contrast), so it read as a source of truth it was not. The applied identity lives in
  `theme.ts` and the SVG artwork beside it.
- The submission file explorer loads blobs up to 1 MiB only; a larger file is shown
  with the binary marker instead of having its whole content decoded into the heap
  per request.
- The startup guards for local accounts and the public URL are allow-lists now, the
  shape `LdapTransportGuard` already used and this changelog's own history argues
  for: refusing only under the profile named `production` let a jar started with no
  profile at all, or with one called `prod`, boot with development backdoor accounts
  or publish result-link tokens over plain HTTP. Both now refuse unless the
  configuration is safe (loopback, for the URL) or a `dev`/`test` profile says so
  explicitly. An instance that was relying on an unnamed profile needs
  `SPRING_PROFILES_ACTIVE` set — the refusal names the fix.
- Documentation and reference fixes found while auditing the deployment path: the
  README's stack versions had drifted (Spring Boot 4.2.0, Modulith 2.2.0, JGit 8.0.0,
  MINA SSHD 2.21.0); `docs/configuration.md` showed the packaged
  `STORAGE_TEMP_DIRECTORY` default without the note that the shipped Compose
  deployment overrides it because the packaged value fails every run in a container,
  and pointed the two CSP rows at a YAML that does not contain them;
  `docs/e2e-test.md` probed with an unpinned `alpine:3.20` and now says plainly that
  the run exercises the `dev` profile, so the production hardening is not under test
  there; `docs/installation.md` described `none` forwarding as if it were dangerous
  when `docs/security.md` correctly calls it safe but blunt; `compose.local.yaml` is
  documented (header comment plus `docs/development.md`) instead of being an
  undocumented overlay.

## [0.1.0] - 2026-10-25

### Added

- Two-container grading on a shimmed runtime. A runtime now records a grading topology,
  and a shimmed one grades the submitted repository in a sandbox container that never
  mounts the hidden tests, talking to a suite container over a shared Unix socket. The
  two paths return different marks for the same submission, so the topology is required
  rather than defaulted, and a shimmed runtime refuses a suite that never connects as an
  infrastructure error instead of scoring it zero.
- Per-test weights. A manifest test may carry a weight, and the score is the weighted
  outcome rather than a plain pass count, so a suite can insist that one particular
  behaviour matters more than the rest.
- A standing student results-overview link, issued on an accepted push. It shows every
  course and class the student has results for in one page, and because the stored value
  is a hash it cannot be shown again: each accepted push rotates the token and revokes
  the link it replaces, so a value already shared in an old terminal stops working.
- Storage of result-token hashes rather than the tokens themselves. The plaintext is
  returned once in the response and never stored; the row keeps the SHA-256 hash and a
  short prefix an operator can recognise a token by, so a stolen table is not a set of
  working credentials.
- A `CODEOWNERS` file routing review of the grading sandbox, the SSH ingress, the security
  configuration and the migrations, which are the paths where a mistake is hardest to undo.
- Fair grading dispatch. A worker now claims at most one job per student and
  skips students who already occupy one, so a single student can no longer put
  an arbitrarily long queue in front of the rest of a course.
- Node.js grading runtimes and Jasmine assignments. Three pinned runtimes
  (`node-22`, `node-24`, `node-26`) grade zero-dependency ESM assignments with
  Jasmine, provisioning a starter repository per student and reporting hidden
  results as TAP through a custom reporter.
- Newest-wins coalescing. Only the most recent unstarted submission for a
  student and assignment is graded; older queued work is marked `CANCELLED`.
  Every push is still recorded, so attempt history is unchanged.
- Rolling hourly push allowances per assignment and per student, counted in the
  database so they hold across restarts and across instances.
- Rejection of a commit that was already submitted to the same repository.
- Queue ceilings per student, per course and per instance.
- `gitgrader.throttle` counter, tagged only with the limit and the decision, and
  a `RATE_LIMIT_TRIGGERED` audit record for every throttling decision.
- Interactive sign-ins, rejected sign-ins and sign-outs by instructors and
  administrators in the audit trail, as `LOGIN_SUCCEEDED`, `LOGIN_FAILED` and
  `LOGOUT` records. Only the interactive form-login entry point records them: a
  Basic-auth actuator scrape or a runner-API call authenticates a peer, not a
  person, and must not crowd the trail.
- Initial self-hostable GitGrader release: Git-over-SSH submission admission,
  assignment grading, instructor and student web interfaces, and PostgreSQL
  persistence.
- Container deployment assets, operational documentation, CI workflows, and
  community policies.

### Changed

- Four response fields that were declared as `List<Object>` and always empty are gone: `recentActivity` from the dashboard, `progress` from a student, the
  test/log placeholders from a submission detail, and `repositories` from a registration.
  The registration one was visible: the success page rendered clone URLs from a list the
  server never filled, so a student saw an empty "Your Assignments". The page now builds
  the clone command from the course key and student number it already has.
- `IllegalArgumentException` no longer maps to 404. An argument the domain
  refuses is a 400; only `EntityNotFoundException` is a 404. A rejected export format and
  a path that escaped its root both used to answer "the requested resource does not
  exist".
- `PATCH /api/v1/students/{id}/status` accepts only the three statuses an instructor can
  move a student to. It previously accepted the whole lifecycle enum and
  answered 409 for the one value it does not implement.
- The runtime request record is named `NewRuntime`, matching `NewSubmission`. It shared a name with the JPA entity, which forced fully qualified
  names at every call site.
- The admin Settings page shows the git commit a build was made from next to the
  application version, so a deployment can be identified without shell access to it.
- The course report is served by a fixed number of queries. It asked per student, then
  per student and assignment, then per graded submission - roughly 9,300 queries for a
  class of 300 - and materialised every test-result row to read a score it did not need.
- A result that has not been graded reports `passed` and `total` as null rather than 0. "0 of 10 tests passed" is a sentence about a run that happened, and an
  ungraded submission has not had one; the score was already null for the same reason.
- The production profile no longer falls back to the standalone `gitgrader`/`gitgrader`
  database credentials. `SPRING_DATASOURCE_USERNAME` and `SPRING_DATASOURCE_PASSWORD`
  must be set under it; an instance without them fails to start rather than reaching a
  real database with credentials anyone can guess. Compose already required both.
- Shutdown is now ordered and returns work rather than stranding it. The SSH
  endpoint stops accepting pushes first, the dispatcher then stops claiming,
  waits up to `grading.queue.drain-timeout` for a running sandbox, and hands
  back whatever is still executing. `spring.lifecycle.timeout-per-shutdown-phase`
  and the Compose `stop_grace_period` were raised above that window; previously
  Compose sent `SIGKILL` ten seconds after `SIGTERM`.
- Submission listings filter in the database. Every filter was previously applied to a
  page that had already been read, so matches on other pages were dropped and the
  reported total counted only the matches on the page in hand.
- The Compose project is named explicitly, so the volume names the grading sandbox is
  bind-mounted from no longer depend on what the checkout directory is called.
- Production bundles no longer carry source maps, which were 5.6 MB of the 7.4 MB the
  application served.

### Fixed

- Serve the results overview page to anonymous visitors. The overview URL printed after a
  push (`/results/overview/<token>`) matched no dedicated security chain and fell through
  to the default one, which redirected to the sign-in page - a page a student cannot
  pass, since students register an SSH key and have no login. The plural path now joins
  the single-result page's chain, which serves both with the same hardened headers.
- Take a row lock before writing a submission's cached status. Two grading runs for one
  submission finish independently - a regrade landing beside the original is enough - and
  the status is a read-then-write behind an `@Version` column, so the second writer found
  a stale version and lost its result to an optimistic-locking failure. The job was
  recoverable through the lease reaper, but only after the submission had sat in the
  earlier run's status.

- Take the Docker socket away from the web application. It was mounted into the container
  that faces students and instructors, and that socket is effective host root: a
  container can be asked for with the root filesystem mounted, so one flaw in the
  application - a dependency, an injection, a stolen instructor session next to a later
  bug - was enough to take the machine. A separate runner service now holds it and offers
  one operation, "grade this submission". The application is configured with
  `grading.runner=remote` and builds no Docker client at all.

  The runner does not take the caller's word for the dangerous parts: it resolves
  workspace and hidden-test paths against its own volumes and refuses anything outside
  them, clamps every limit to its own ceilings so a caller can ask for less and never for
  more, and applies its own hardening - no network, capabilities dropped, read-only root,
  unprivileged user - none of which appears in the request. A shared secret
  (`GRADING_RUNNER_API_SECRET`, generated by `scripts/install.sh`) authenticates the
  caller in constant time, and both halves refuse to start without it.
- Pin `httpclient5` to 5.6.4 ahead of docker-java, which still resolves 5.6.1.
  CVE-2026-71290 (9.1): the `BUILTIN` hostname-verification policy has no effect on the
  async client, so a client that believes it is verifying certificates accepts one issued
  for a different domain. This is the client the grading runner talks to the Docker daemon
  with.
- Pin `httpcore5` and `httpcore5-h2` to 5.4.4 for CVE-2026-54399 and CVE-2026-54428
  (7.5 each), which `httpclient5` still brought in at 5.4.2. A peer can exhaust memory
  with an HTTP/1.1 message carrying excessive headers, or with an oversized HPACK block
  sent before the HTTP/2 settings limit applies.
- Pin Bouncy Castle to 1.86 for CVE-2026-8763 and CVE-2026-13506, which the SSH key
  parsing and the result-token cryptography depend on. A crafted key or token input
  reaches the vulnerable parser before any authentication happens, so the fix is a
  version pin rather than a code change.
- Refuse to start a production instance whose `app.public-url` is plain `http://`.
  Every result link is built from it and the link is the whole credential for a
  student's marks, printed into their terminal after each push, so the default left an
  operator handing out one bearer token per submission in the clear. Loopback still
  works, because that is the demo.
- Answer a refused API call with `403 problem+json` instead of a redirect to the sign-in
  page. A CSRF failure sent `302` with the session identifier in the URL path, which is
  how a session ends up in a proxy log, and the SPA followed it and parsed a login page
  as its answer.
- Challenge an unauthenticated actuator scrape with `401` and `WWW-Authenticate` rather
  than redirecting it. Prometheus follows the redirect, stores the sign-in page as the
  metrics response, and reports nothing.
- Prove the grading sandbox mounts from outside the sandbox. The check that shipped
  earlier lived inside the grading container and reported through the exit status and
  standard error the submission controls, so a student could forge it and have their own
  run recorded as broken infrastructure rather than graded.
- Charge the per-IP SSH allowance once per connection rather than once per offered key.
  A client offers every key it holds until one is accepted, so a student with three keys
  spent three of their site's allowance on one push and a class behind a single campus
  address locked itself out before most of it had connected.
- Scope deadline-extension revocation to the assignment named in the URL, which was
  otherwise revoking whichever extension id was supplied.
- Send `Cache-Control: no-store` with a result response. The link is the whole
  credential, and nothing should keep the page it opens.
- Enforce LDAP transport security instead of only documenting it.
  `security.ldap.verify-certificate` and `security.ldap.referral` were declared and
  documented but never read, so an operator who enabled LDAP against the default
  `ldap://` URL sent instructor passwords and the manager bind credentials in plaintext
  while believing certificate verification was on. The property that never had an effect
  is gone, `referral` reaches the directory context, and a plain `ldap://` URL is refused
  wherever LDAP is enabled - `dev` and `test` are the explicit exceptions, because the
  demo ships a directory without TLS.
- Scope SSH key revocation and replacement to the owning student. Both endpoints checked
  that the student named in the URL existed and then acted on whatever key identifier was
  supplied, so an instructor could revoke or replace another student's key through a
  mismatched path and lock them out of pushing.
- Record the signing key on accepted submissions. The ownership check resolved the
  fingerprint to a registered key and discarded the identifier, leaving
  `submissions.signature_key_id` null on every row; a fingerprint alone does not survive
  the key being deleted.
- Create `.env` readable only by its owner. It holds the database and directory
  passwords, and both `cp` and an editor leave it readable by every account on the host.
- Score a submission only against the tests its hidden manifest declares. The sandbox
  runs the reporter and the submission in one container, so both write to the same
  standard output, and every line matching TAP's status syntax was recorded as a test
  result. A submission that printed `ok 1 - anything` therefore minted passing tests and
  diluted the suite until the percentage said whatever it wanted. The manifest now
  decides which tests exist: one result per declared test, output naming anything else
  discarded, a test the output never reported recorded as not executed, and a test
  reported twice never counted as passed. A suite published without a manifest is
  refused as an infrastructure error rather than graded on output it cannot verify.
- Refuse a student number, course key or assignment key that could name a directory
  other than its own. A registration carrying `../` in its student number produced a
  repository path that normalised onto another student's bare repository: the two stored
  paths differed, so both satisfied the unique index, and each student then authenticated
  with their own key against a repository they shared.
- Reject a push that introduces more than 1000 new commits instead of silently
  truncating the walk at that number. Commits past the ceiling were never
  signature checked and were admitted anyway, so a large enough push could carry
  unsigned history in behind a signed tip.
- Refuse non-fast-forward pushes. JGit permits them unless
  `receive.denyNonFastForwards` is set, so a student could rewrite a branch and
  orphan commits that recorded submissions still reference, leaving a re-grade
  unable to find them.
- Enforce `git.max-push-size`, `git.max-file-size` and `git.max-file-count`,
  which were configurable and documented but applied nowhere.
- Enforce `security.rate-limits.ssh-auth-per-minute-per-ip` and
  `login-per-minute-per-ip`, which were likewise configurable and never
  consulted.
- Bound the SSH transport: authentication timeout, idle timeout, maximum
  authentication requests per connection, and maximum concurrent sessions.
- Publish a container image only from a semantic-version release tag, and move `:latest`
  only for a stable one. A manual run from a branch previously published that branch as
  an image tag and repointed `:latest` at it.
- Mint a push's overview token on one transaction instead of retiring on one connection
  and inserting on another. The insert has to check `uq_srot_one_active_per_student`,
  and the retire that frees the row for it was uncommitted on a connection the same
  thread was holding, so the check could not see it and waited - with nothing left that
  could ever release it. Every push from a student who already held a token hung there
  and kept its pool connections, and once enough had, the ten-connection pool had nothing
  left for authentication either: the grader then answered every clone and push in the
  course with `Permission denied (publickey)`. Each attempt now owns its transaction, so
  a lost race rolls back whole and the retry re-reads, and the retire is flushed before
  the insert so the insert never meets the row it is replacing.

- Open the assignments page in a fixed number of requests. The form listed the templates
  and the test suites and then asked each one for its versions, so an established course
  issued several hundred requests on a cold load and the form waited on all of them. The
  published set now arrives in one response, and publishing a version refreshes it.
- Keep the scripts and the deployment on the same helper image. `backup.sh`, `restore.sh`
  and `install.sh` each named their own Alpine and only Compose was watched for updates,
  so the three had drifted two releases apart; the version now lives in one place and CI
  compares it against Compose.
- Enrol a student on the course they registered for. `CourseAdministration.enroll` had no
  caller and no endpoint, so a self-registered student ended up with a repository per
  assignment and no enrolment - and every course report, which is the instructor's view
  of how a class is doing, listed nobody at all.
- Adopt a repository that is already on disk instead of refusing it. The row and the
  directory are not written together, so anything that failed after the directory was
  created - or a database restored from a backup older than the volume beside it - left
  the registration event retrying onto the same directory forever, and the student with a
  repository they could never push to.
- Pass the documented settings through to the application. `compose.yaml` named only a
  third of them, so an operator who configured LDAP in `.env` as `docs/installation.md`
  describes got an application that never saw the URL, the base DN or the credentials.
- Stop reporting a healthy instance as DOWN. Boot's LDAP health indicator reads
  `spring.ldap.urls`, which this application does not use, so it probed `localhost:389`
  and failed `/actuator/health` on exactly the deployments that do use a directory.
- A submission that is already being graded refuses a second run. A regrade queued while
  the first was still going gave one submission two writers for its status, and the one
  that finished last won - an older attempt could publish over a newer result.
- A push of many commits signed with one key asks the key registry once rather than once
  per commit, and the tip is verified once rather than twice.
- The stored commit subject is capped at 4 KiB. The column is unbounded and a push may
  carry 10 MB objects, so one commit could bloat the database and every page that listed
  it.
- A sandbox whose mounts did not arrive is an infrastructure failure, not a zero. Docker
  answers a bind whose source it cannot resolve by creating an empty directory and
  starting the container anyway, so the install step failed against an empty workspace,
  no report was produced, and every declared test was recorded as not executed - which
  scored the student zero for a mount the platform got wrong. The sandbox now checks its
  own mounts before running anything of the student's, and `scripts/install.sh` sets the
  mount roots from the live volumes and proves the daemon can resolve them before it
  reports success.
- `grading.max-parallel-jobs` bounds real concurrency. It claimed that many jobs and then
  ran them one at a time on the polling thread, so throughput was one container per
  instance while the surplus leases aged towards expiry before they could start.
- A grading worker whose lease expired or was reclaimed can no longer commit its result
  on top of whoever took the job over. Every job carries a lease generation, and starting,
  succeeding, and failing are conditional on still owning the current lease. Shutdown
  cancels an in-flight sandbox and waits for it to stop before handing the job back,
  instead of requeueing work that was still running.
- A submission's status cannot regress out of a terminal state under a concurrent or
  stale writer.
- Awarded points are computed from the pass ratio rather than from the already-rounded
  display percentage, which shifted the last cent on some point scales.
- A push carrying several refs is judged in full before any of it is recorded. One refused
  ref used to leave behind a submission and a result link for a ref that never landed, and
  the submission recorded `refs/heads/main` whichever branch the push actually updated.
- The instructor interface: publishing a runtime sent a report format the backend rejects,
  which blocked the only path to publishing anything; a published test suite version stayed
  invisible until a reload; deadlines were converted in the browser's timezone rather than
  the one the instructor chose; an unparseable date threw out of the submit handler and
  discarded the form; a cleared numeric field submitted zero; and error banners rendered
  empty for any failure that was not `problem+json`. API responses are now validated
  against their schemas at the boundary instead of being cast unchecked.
- A push is graded once. Spring Modulith replays an event publication it never saw
  marked complete, which is what a process dying between the listener's commit and that
  mark produces. The replay ran the whole queueing path again, so one push superseded the
  job its own first delivery had queued, took a second sandbox, and replaced the result
  the student had already been shown. A regrade is still a deliberate second attempt.
- A commit is recorded against a repository once, enforced by the schema and not only by
  the admission check. `submissions_unique_commit` included `received_at`, so the same
  commit pushed twice a second apart produced two distinct keys and the constraint
  accepted precisely the duplicate it is named for.
- Restore can verify the backup it is given. `scripts/backup.sh` recorded each checksum
  against the path it was told to write to, so a backup taken to the default `./backups`
  listed `./backups/gitgrader-.../postgresql.dump`, and the restore - which verifies from
  inside the backup directory - looked for that path beneath it and found nothing. Every
  such restore failed its own checksum check before touching anything.
- Backup and restore act on the volumes the application actually uses. Both derived the
  Compose project name from the checkout directory, but `compose.yaml` pins it and `-p`
  and `COMPOSE_PROJECT_NAME` override it. A checkout named anything else addressed
  volumes that did not exist, which Docker answers by creating them empty: backup wrote
  well-formed archives of nothing, and the loss surfaced only at restore. The name now
  comes from Compose, a missing volume fails the backup, and restore stops the
  application before emptying the volumes mounted into it.
- A shutdown during grading no longer consumes one of a submission's attempts.
  Three restarts while a run was in flight used to exhaust `max-attempts` and
  permanently mark the submission `INFRASTRUCTURE_ERROR`. An expired lease still
  consumes an attempt, which is what keeps a job that hangs its worker bounded.
- Requesting a regrade queues one. The endpoint answered `202 Accepted` and created no
  grading run, so a submission was never regraded.
- Course reports record the score a run actually earned. A submission's status was used
  as the score, so every attempt below its assignment's pass threshold was reported as
  zero points rather than the percentage it achieved.
- Editing an assignment or a course no longer moves its dates. The form seeded its
  date-time controls with UTC digits and read them back as local time, so saving an
  unchanged form shifted the deadline by the editor's offset, and each further save
  shifted it again.
- A failed request for the deployment's settings no longer renders a blank page, and an
  expired session returns to the sign-in page instead of an empty one.
- The assignment page reports that its templates, test suites or runtimes could not be
  loaded instead of showing a spinner that never resolves.
- Backups no longer archive the running PostgreSQL data directory, and restores no longer
  empty it underneath the server. The database is captured and restored through the
  logical dump alone.

### Security

- Pin every GitHub Actions step to a commit SHA instead of a moving major tag. A tag is
  writable by whoever owns the action, and `container.yml` runs with `packages: write`
  and an attestation identity, so a retagged `v7` would have been enough to publish an
  image under this project's name. Dependabot keeps the pins current through the
  `github-actions` ecosystem it already watches.
- Pin the PostgreSQL image by digest, as the alpine helper beside it already was. The
  database is the one component holding state, and it was the one pulled by a tag that
  can be moved underneath a running deployment. The development directory image is
  pinned for the same reason.
- Stop writing the fingerprint of an unregistered SSH key into the log at info. A key
  that resolves to nobody belongs to whoever tried it, which on a public SSH port is
  mostly scanners, so the operational log accumulated public key material for people
  with no relationship to the service. Registered-key events are unchanged; the
  fingerprint is still there at debug for anyone diagnosing a refused push.
- Rename `GRADING_RUNNER_SECRET` to `GRADING_RUNNER_API_SECRET` in `.env`, the install
  script and the documentation. The property has always been `grading.runner-api.secret`
  and Compose bridged the two names, so anyone deploying without the shipped Compose file
  set a variable that bound to nothing and then read a startup failure naming a variable
  they had never seen. Existing `.env` files fail loudly with the new name in the
  message.

[Unreleased]: https://github.com/git-grader/gitgrader/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/git-grader/gitgrader/releases/tag/v0.1.0
