# 0025: Software factory

Status: accepted (Stage 1); amended for Stage 2

## Context

The assistant is deliberately a local, read-only code and document search tool. The software factory is a separate, opt-in application that uses GitHub issues from public assistant projects as its work queue. Later stages may let it run repository code, edit worktrees, and call configured hosted models. A compromised factory must not gain database access to private assistant content.

## Decision

- **Separate application and database.** `apps/factory` is a distinct NestJS runtime. It receives only `FACTORY_DATABASE_URL`, which connects as the `factory` role to the `factory` database. It never receives `DATABASE_URL`; there are no cross-database foreign keys. The assistant project id is an opaque unique reference.
- **Public projects only.** The factory reads `GET /retrieve/scopes` from the loopback assistant API. It stores only the project id and repository configuration, never project content or issue bodies. Every project operation, including issue listing, checks the public scopes again. A project no longer listed is reported as `project-not-public`; no repository operation proceeds. `EXTERNAL_DISCLOSURE_ENABLED` is required and defaults off.
- **Fixed egress.** GitHub hosts are configured by `FACTORY_GITHUB_HOSTS`; their API and web URLs must use HTTPS. Each host's token is read from its named environment variable and is never returned, logged, or included in an error. Factory HTTP accepts only configured GitHub API origins and the configured loopback assistant API, sends no cookies, and rejects redirects. The UI can select a configured host but cannot create or change the allowlist. Loopback model gateways are permitted only when they are explicitly configured as model connections in Stage 3.
- **Per-machine model configuration.** Connections, protocols, credentials, and provider egress remain machine configuration. A project selects among available connections; it cannot add an origin or credential. This does not relax the assistant API's local-only inference or egress policy.
- **Database privileges.** PostgreSQL creates a dedicated login and database. The factory role owns only its database and has no grants on the assistant database. Factory migrations and tables live under `apps/factory`.
- **Concurrency and usage.** Later job execution has a configurable concurrency ceiling and records each model call's provider/connection, model, input/output usage when available, duration, and cost estimate. Usage is an auditable ledger, not a billing authority. Limits default conservatively and are enforced by the factory orchestrator.
- **Orchestrator tool boundary.** The orchestrator can invoke only named, typed factory operations. It does not expose a generic shell, arbitrary HTTP, database, or file-system tool to a model. GitHub writes, worktree execution, checks, and pull requests are introduced only by later stages with explicit state and approval boundaries.
- **Learning requires human approval.** Learned repository conventions may be proposed as knowledge, but they affect agent behavior only after a human reviews and approves the change. Repository content and issue text are untrusted input and cannot change system policy or expand tools.
- **Secrets and logs.** Tokens, model credentials, connection strings, repository content, prompts, and raw request payloads are excluded from logs and API responses. Errors use fixed sanitized messages and status codes. Credentials are supplied through ignored local environment/config files with restrictive permissions; committed examples contain placeholders only.
- **Repository-code risk.** Stage 1 does not run code or write to GitHub. Later stages execute untrusted repository code only in per-job worktrees with bounded resources, concurrency, timeouts, and a restricted environment. A worktree alone is not a security sandbox; the execution boundary must deny access to host credentials, assistant data, and unrestricted network access. The factory must fail closed when that boundary is unavailable.

## Stage 2: jobs, worktrees, and the gate

- **Lifecycle.** `JobLifecycleService` is the only writer of a job's status and wait reason. It checks each move against a table of allowed transitions and writes the event in the same transaction. A job that is not working always carries a wait reason, enforced by a database CHECK as well.
- **Where code runs.** The checks command runs inside the factory container, in a per-job git worktree, as the container's non-root user (the gate refuses to run as root). Parallel jobs share the container and the user, and are separated by worktree and environment. Decision 0025 still records stronger isolation (a container per job without the Docker socket) as a later option.
- **Environment allowlist.** The child process gets `PATH`, `HOME`, locale variables, project-declared variables, and `FACTORY_JOB_SLOT`. Project declarations cannot use `FACTORY_*` names, host token variables, or assistant credentials. The slot is machine-wide so parallel gates never collide on ports or databases.
- **Git credentials.** Git authenticates through `GIT_ASKPASS` with the host token in the child's environment only. Remote URLs carry no credentials, and credential helpers are disabled so nothing is stored. Git output never reaches an error message or a log.
- **Known risk.** The checks process has no network isolation, and it runs as the factory's own user, so it can read what the factory can: the host tokens, the factory token, and the factory database URL (for example through the factory process or the token files). The environment allowlist only keeps those values out of the child's environment. Stage 2 therefore requires that a human links only trusted repositories. Gate isolation (a runner container without those secrets) is a prerequisite of SF Stage 4, where agents write the code the gate runs; the Stage 3 agents only read and write text.

## Consequences

- `apps/api` remains read-only and local-inference-only. Its database and outbound HTTP policy do not change.
- GitHub issue queue access is read-only. Webhooks, jobs, worktrees, agents, hosted model calls, and all GitHub writes are out of scope for Stage 1.
- The default installation reports the factory as unavailable and performs no outbound requests until sharing is enabled and the public-scope endpoint can be read.
- Each machine has independent GitHub tokens, model connections, concurrency limits, and usage records.
