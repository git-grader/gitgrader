# Security model

GitGrader accepts untrusted student repositories and runs untrusted code. It is
not a general-purpose sandbox and must be deployed as a security-sensitive
service on infrastructure appropriate for that risk.

## What is trusted

```mermaid
flowchart TB
  student([Student]):::person

  subgraph hostile["Treated as hostile"]
    push["Pushed repository<br/><i>arbitrary content</i>"]:::bad
    code["Student code<br/><i>arbitrary execution</i>"]:::bad
  end

  subgraph service["Trusted: the service"]
    app["Application<br/><i>no Docker client at all</i>"]:::good
    runner["Runner service<br/><i>one job, nothing else</i>"]:::good
    hidden[("Hidden tests<br/><i>instructor-only</i>")]:::secret
  end

  subgraph danger["Effectively host root"]
    engine["Docker Engine<br/><i>socket held by the runner alone</i>"]:::risk
  end

  sandbox["Grading sandbox<br/><i>non-root, no network, read-only root,<br/>dropped capabilities, CPU/memory/PID limits, timeout</i>"]:::box

  student -->|"signed push"| push
  push --> app
  app -->|"asks for a sandbox<br/>over an internal API"| runner
  runner -->|"starts a sandbox"| engine
  engine --> sandbox
  code --> sandbox
  hidden -->|"read-only, one run"| sandbox
  sandbox -->|"score and per-test outcome only"| app
  app -->|"category and hint, never the test"| student

  classDef person fill:#0D162C,color:#fff,stroke:#0D162C
  classDef bad fill:#DC2626,color:#fff,stroke:#b91c1c
  classDef good fill:#2563EB,color:#fff,stroke:#1e4fc4
  classDef secret fill:#475569,color:#fff,stroke:#334155
  classDef risk fill:#B45309,color:#fff,stroke:#92400e
  classDef box fill:#DCE3EA,color:#0D162C,stroke:#94a3b8
  style hostile fill:#fef2f2,stroke:#fecaca
  style service fill:#F5F7FA,stroke:#DCE3EA
  style danger fill:#fffbeb,stroke:#fde68a
```

**Reading it.** Red is content the service assumes is hostile. Blue is the
service itself, split into the application and the runner that holds the socket.
Grey is material a student must never see. Amber is the one edge where a
compromise stops being contained.

Student code only ever executes inside the sandbox, never in the application.
Hidden tests enter that sandbox read-only for a single run and leave it only as
a score and a category, never as a name or an assertion. In the shipped Compose
deployment the application does not hold the Docker socket — it builds no Docker
client at all — and asks a separate runner service for a sandbox over an
internal API, so compromising the application is *not* compromising the host.
What is left to contain is a compromised runner, a much smaller surface: it
claims no jobs, serves no SSH, publishes no port, and exists only to start one
sandbox. The hardening below narrows what a submission can do; the runner's
narrow API is what keeps a broken application off the host.

> A single-process deployment that starts the application with
> `grading.runner=docker` (the default) gives the application direct socket
> access and collapses this boundary. It is a development convenience only;
> never use it where students can reach the instance.

## Execution isolation

The Docker runner runs sandboxes as a non-root user with the network disabled,
a read-only root filesystem, bounded tmpfs, dropped capabilities,
`no-new-privileges`, PID/CPU/memory limits, a timeout, a log-size limit, and
short-lived container cleanup. These reduce risk; they do not make kernel or
Docker vulnerabilities impossible. Patch the host and runner images promptly.

Hidden tests must never appear in: student Git repositories; templates; clone
URLs; student-facing result pages; student-facing logs; public API responses or
OpenAPI examples; or diagnostic/support logs. Store them only below the separate
tests directory and mount them read-only for a single grading run. Raw hidden
test names, assertion output, and grading logs are instructor-only.

**Hidden is confidential from the submission on a shimmed runtime.** A shimmed
runtime such as the shipped Node images grades in two containers split by the
grading-runtime protocol: the sandbox container (S) holds the submitted
repository and never mounts the hidden tests; the suite container (T) mounts
them read-only. S and T communicate only over a shared Unix socket, and the
protocol pins what crosses that socket to JSON values — assertions, expected
values, sources, and stack traces are never transmitted. A hidden suite is
therefore unreadable by a determined student, not merely withheld from the
result.

The split does not change the manifest's authority (below). Legacy
single-container runtimes (no shim kind) retain an earlier caveat: in a shared
interpreter a test callback's source is available from the function object
itself, so such a suite is withheld from the result while a run is in progress.
Set assessment policy for a shimmed runtime accordingly: treat the hidden suite
as unreadable by a determined student.

## Grading integrity: the manifest decides what exists

In a legacy single-container run, the reporter and the submission share standard
output: nothing distinguishes a line the test reporter emitted from one the
submission printed itself. A shimmed run has already separated them — only T
writes to the stream the runner parses — but the manifest stays the authority in
both topologies, because a suite can miscount its own runs.

`manifest.json` is therefore the authority on which tests exist, not the output.
Exactly one result is recorded per declared test, in manifest order; a line
naming anything else is discarded; a declared test the output never reported is
`NOT_EXECUTED`; and a declared test reported twice is not counted as passed,
because a suite reports each test once. A suite published without a manifest, or
with one declaring no tests, is refused as an infrastructure error rather than
graded — a run that cannot produce a defensible grade must never produce a mark.

For a legacy single-container run this still leaves a submission that guesses a
hidden test's exact name and forges a pass for a test that never ran: both sides
share standard output, which is why hidden names stay secret — the result page
shows a category and a hint, never a name. A shimmed run closes even that: S's
standard output never reaches the reporter, so nothing the submitted code prints
can mint a result line.

## The Docker socket, and what is on each side of it

Access to `/var/run/docker.sock` is effectively host root. The Docker API can be
asked for a privileged container with the host filesystem mounted, so anything
holding that socket can take the machine. No amount of container hardening
changes that; it is a property of the API, not of the container asking.

The application therefore does not hold it in the shipped topology. The
deployment is:

**Web app → internal API → runner service → Docker Engine**

The runner service is the only container with the socket. It runs the same image
as the application with two things switched off — it claims no jobs from the
queue and serves no SSH — and it publishes no host port, so only the internal
network can reach it. The web application is configured with
`grading.runner=remote` and builds no Docker client at all: there is no code path
from a request to the daemon. (A single-process deployment with the default
`grading.runner=docker` does hold the socket; see the warning at the top.)

What the runner will do is deliberately one thing: *grade this submission*. It is
not a proxy for the Docker API, and the request does not get to decide the
dangerous parts. Before a container exists, the runner:

- resolves the workspace and hidden-test paths against its own volumes and
  refuses anything outside them, traversal included;
- clamps the timeout, memory, CPU, PID and log limits to its own ceilings, so a
  caller can ask for less and never for more;
- applies its own hardening — no network, all capabilities dropped, read-only
  root, `no-new-privileges`, unprivileged user — none of which is in the request.

A shared secret (`GRADING_RUNNER_API_SECRET`) authenticates the caller, compared in
constant time. That secret is what stops something else on the internal network
asking for a run; it is not what makes this a boundary. The boundary is how
little the operation offered can be talked into doing. Both halves refuse to
start misconfigured: a runner without a secret would accept runs from anything
that reached it, and a web tier without one could not grade at all.

A compromised web application can therefore ask for a sandboxed run of a
digest-pinned image, and cannot ask for anything else.

A socket proxy with an API allow-list is a weaker version of this and remains an
option for an existing deployment, but it narrows reach rather than removing it:
the allowed API set still has to be reviewed as privileged.

## Identity, keys, and attribution

SSH transport identity is the registered public key. The system accepts selected
key types and enforces a minimum RSA modulus of 3072 bits. Protect host-key and
database backups, reject private keys at registration, retain key revocation
history, and rotate/revoke lost keys.

Each accepted commit is checked for an SSHSIG made by a key registered to the
same student. A verified signature proves only that the commit was signed by a
key registered to that student. It is **not** evidence of unaided authorship,
and self-registration does **not** verify identity. Use assessment policy,
supervision, and review processes for authorship claims.

Result URLs use high-entropy opaque tokens. Store only their hash plus a short
support prefix; expire and revoke tokens, limit lookup attempts, and never log
the complete value. Registration, login, SSH authentication, token lookup, and
HTTP Basic credentials presented to the actuator endpoints use rate limits; the
last of these shares the sign-in allowance per address, so one address gets one
budget across both credential entry points. Requests that present no credentials
are not counted, so a flood cannot drain an administrator's allowance. Audit
events use hashed source IPs and must not contain private keys, passwords, or
complete tokens.

Interactive sign-ins, rejected sign-ins, and sign-outs by instructors and
administrators join that trail as `LOGIN_SUCCEEDED`, `LOGIN_FAILED` and `LOGOUT`
records carrying the hashed source address and the account name but never the
password. Only the interactive form-login entry point records them — an HTTP
Basic scrape over an actuator endpoint or a runner-API call authenticates a
peer, not a person, and must not crowd the trail.

Those limits count the address the servlet container reports, never an
`X-Forwarded-For` header read straight off the request: a client sets that
header itself, so counting it would let one caller land in a new bucket on every
attempt. Behind a reverse proxy, every client arrives as the proxy and shares
one bucket unless `server.forward-headers-strategy` is set to `framework` or
`native`, which makes the container resolve the real client first. Set it when,
and only when, the proxy is trusted to overwrite the header it forwards.
Leaving it at `none` behind a proxy is safe but blunt: the limits then apply to
everyone at once.

## Push admission and abuse limits

A push is admitted only if it updates a branch under `refs/heads/`, is not a
deletion, is not a non-fast-forward, arrives while the assignment accepts work,
introduces at least one and at most 1000 new commits, produces a tree within
`git.max-file-count`, stays within `git.max-push-size` and `git.max-file-size`,
carries a commit not already submitted to that repository, and — when signing is
required — has an acceptable SSHSIG on **every** commit it introduces.

The account behind the SSH key must also still be active. The profile is looked
up again at admission rather than trusted from the handshake, so a suspension or
archive that lands mid-session takes effect on the next push, and the source of
a refusal is the student's own status: suspended and archived profiles cannot
push, and a self-registration that is still unverified cannot push under a
deployment that sets `app.registration.require-instructor-verification` (it can
anywhere else — see the registration policy in configuration.md).

The commit ceiling refuses the push rather than truncating the walk: truncating
would leave commits past the ceiling unverified while still admitting them,
letting a large enough push carry unsigned history in behind a signed tip.
Treat the ceiling as part of the signature guarantee, not just load control.

Non-fast-forwards are refused. JGit permits them unless told otherwise, and a
student who rewrites a branch can orphan commits that recorded submissions still
reference, leaving a re-grade unable to find the tree it is supposed to score.
The size limits are applied by the receive-pack itself rather than the admission
hook, because a pack is fully received and parsed before the hook runs: refusing
there would happen only after the bytes had already been written.

Sustained load is bounded per student rather than per address, because a student
is identified by a registered key and an address is not. A student may make
`security.rate-limits.submissions-per-hour-per-assignment` pushes to one
assignment and `submissions-per-hour-per-student` in total each rolling hour.
These are counted in the database, so unlike the in-memory per-address limits
they survive a restart and hold across instances. Only the newest unstarted
submission for a student and assignment is graded; an older queued run is
withdrawn as `CANCELLED`, and the grading dispatcher gives one student at most
one worker at a time so a single student cannot occupy the queue.

Every refusal and supersession is written to the audit trail as
`RATE_LIMIT_TRIGGERED` with the limit, the decision, the student, and the course,
and counted by the `gitgrader.throttle` metric. The metric carries only the limit
and the decision as tags: tagging it with a student or an assignment would give
it unbounded cardinality, which is how a metrics backend is brought down by the
very traffic these limits exist to survive. Look up an individual student in the
audit trail, not in the metrics.

The SSH transport is bounded independently of any of this: an unauthenticated
connection is dropped after 30 seconds, an idle one after `git.idle-timeout`, a
connection may attempt at most six keys, and the endpoint accepts a bounded
number of concurrent sessions. Because every student connects as the same fixed
user, that session ceiling is instance-wide rather than per student.

## LDAP and transport

LDAP authenticates instructor/administrator identities and maps configured group
membership to roles. Use LDAPS or StartTLS, validate certificates, protect bind
credentials as secrets, and keep LDAP debug logging disabled in production.
Use TLS at the reverse proxy for all HTTP traffic, secure cookies, and restrict
Actuator/metrics access. Local development accounts are disabled under the
production profile and production startup rejects their use.

Every chain sends `Strict-Transport-Security` on secure requests — one year,
without the `includeSubDomains` or `preload` extensions, which are decisions for
the domain's owner rather than defaults this service makes. The header is only
ever sent when the request itself is secure, so the plain-HTTP demo is
unaffected; behind a TLS-terminating proxy it arrives once
`server.forward-headers-strategy` makes the container see the real scheme.

The startup guards for the three ways a deployment can be weaker than it looks —
plaintext LDAP, local accounts, and a plain-HTTP public URL — are allow-lists,
not denials of one profile name: each refuses unless the configuration is safe
or a `dev` or `test` profile says so explicitly. An instance started with no
profile, or with one called `prod`, is refused exactly like one started with
`production`.
