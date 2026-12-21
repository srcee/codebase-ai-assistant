# SF Stage 2 — Jobs, Worktrees, Concurrency, and the Gate

**Goal:** Turn a factory issue into a job with a recorded lifecycle, give it its own git worktree, run several jobs at once within machine, project, and provider limits, and run the project's checks. Agents come in Stage 3; here a human starts jobs and the gate runs on the base branch and on job branches.

**Status:** Implemented. Notes on how the plan was realized:

- A started job (a free slot and a prepared worktree) moves from `queued` to `build`; a human is the builder in this stage. Requesting a gate (`POST /factory/jobs/:id/gate`) moves a `build` job to `gate` with `waiting_for_gate_slot`, and the scheduler (or the request itself) starts it when a gate slot is free. A finished gate returns the job to `build` and records the round and a `checks` artifact.
- `FACTORY_JOB_SLOT` is the gate's machine-wide slot number (0 to `FACTORY_MAX_CONCURRENT_GATES` minus 1), so gates of different projects also never share a port.
- `POST /factory/projects/:projectId/verify` is synchronous and answers `409` while every gate slot is busy; its result is shown once and not stored.
- The Backlog column lists labeled open issues that have no active job. Installing dependencies is part of the checks command.
- Resuming a paused job puts it back in `queued` with `waiting_for_slot`, so a resume never exceeds a limit; when a slot frees up it continues in its existing worktree. A paused gate run is abandoned.
- `factory_job_events` refuses updates with a trigger; rows are only removed with their job.

**Prerequisites:** SF Stage 1, decision 0025.

## Steps

1. Schema (`apps/factory`):
   - `factory_jobs`: project id, issue number, issue title, status, wait reason, risk, surfaces, branch, PR number, settings snapshot (JSON), timestamps. One active job per issue (partial unique index).
   - Status values (CHECK): `queued`, `intake`, `needs_info`, `spec`, `build`, `gate`, `review`, `approve`, `awaiting_merge`, `needs_human`, `merged`, `closed`, `rejected`, `failed`, `paused`.
   - Wait reason values (CHECK, nullable): `waiting_for_slot`, `waiting_for_gate_slot`, `provider_rate_limited`, `provider_unavailable`, `budget_reached`, `awaiting_author`, `awaiting_merge`, `round_limit`, `project_not_public`, `paused_by_human`. A job that is not actively working always has one, so "why is it stuck" has a stored answer.
   - `factory_job_events`: job id, from status, to status, wait reason, actor (`human`, `system`, or an agent role), reason code, short note, time. It's append-only.
   - `factory_rounds`: job id, round number, gate result (`pass`, `fail`, `error`), started and finished times.
   - `factory_artifacts`: job id, optional round, kind (`checks` in this stage), verdict, body (markdown), timestamps.
2. Job state machine:
   - `JobLifecycleService` is the only writer of `factory_jobs.status` and `wait_reason`. It checks each move against a table of allowed transitions, writes the event in the same transaction, and refuses anything else.
   - Resuming after a restart reads the jobs and their last event. Nothing is kept only in memory.
3. Project settings, part 1:
   - `factory_project_settings`: concurrency (default 1), checks command, check timeout, per-job check environment (see the gate), protected paths (globs), worktree retention.
   - `GET` and `PUT /factory/projects/:projectId/settings`. A job copies the effective settings into its snapshot when it starts.
4. Repository and worktrees:
   - A `factory-work` volume holds one clone per linked project and one worktree per job under it, on branch `factory/<issue>-<slug>`.
   - Git authenticates through `GIT_ASKPASS` with the host token. The token is never written into a remote URL, `.git/config`, or a log.
   - Fetch before each job; worktrees are removed when a job ends, after the retention setting.
   - Each project clone has one lock. `fetch`, `worktree add`, `worktree remove`, rebase onto a fresh base, and `push` take it; work inside a worktree (agents, the gate) does not, so jobs of one project run in parallel.
   - Each worktree installs its own dependencies. Disk use per job is reported in the job page.
5. Gate:
   - `GateService` runs the checks command in a worktree as a child process. It uses a non-root user, the worktree as working directory, a timeout, and an output cap.
   - The child's environment is an allowlist: `PATH`, `HOME`, locale, and project-declared variables. GitHub tokens, provider keys, the factory token, and `FACTORY_DATABASE_URL` are never passed.
   - Parallel gates must not collide. The factory adds `FACTORY_JOB_SLOT` (0 to concurrency minus 1) to the child environment, and project-declared variables may use it, for example `PORT=4300+${FACTORY_JOB_SLOT}` or a per-slot test database name. Tool daemons and shared caches (for example `NX_DAEMON=false`) are turned off per project setting.
   - The result and the capped output are stored as a `checks` artifact. The output is never written to logs; logs carry job id, exit code, and duration.
   - A protected-path check fails the gate when the diff against the base branch touches a protected glob.
6. Routes:
   - `POST /factory/projects/:projectId/verify` runs the gate on the base branch, to prove the checks command works.
   - `POST /factory/projects/:projectId/jobs` `{ issueNumber }` creates a `queued` job.
   - `POST /factory/jobs/:id/gate` runs the gate on the job branch (manual in this stage).
   - `POST /factory/jobs/:id/pause`, `/resume`, `/reject` `{ reason }`.
   - `GET /factory/projects/:projectId/jobs` and `GET /factory/jobs/:id` return the job, events, rounds, and artifacts.
7. Scheduler and concurrency:
   - A polling loop picks `queued` jobs. It skips projects that are not public and pauses their running jobs with `project_not_public`.
   - Three limits apply together: the project's `concurrency`, a machine-wide `FACTORY_MAX_CONCURRENT_JOBS` (default 2), and `FACTORY_MAX_CONCURRENT_GATES` (default 1), because checks are the heaviest step. A per-connection limit joins them in Stage 3.
   - Two issues on one project need concurrency 2; two issues on each of two projects need each project at 2 and the machine limit at 4.
   - A job held back by a limit stays `queued` with `waiting_for_slot` or `waiting_for_gate_slot`. Free slots go to the oldest waiting job, round-robin across projects, so one busy project cannot starve another.
   - Limits are read on every tick; lowering one never stops running work, it only holds new work.
8. Web:
   - A Kanban board. Each issue is a card that moves left to right through the pipeline columns: Backlog (labeled issues without a job), Queued, Intake, Spec, Build, Gate and review, Approve, Awaiting merge, Done. A side lane holds Needs info, Needs human, Paused, Failed, and Rejected. Columns for later stages show empty until those stages ship.
   - A card shows the issue number and title, the current step, the round, elapsed time, and the wait reason when it is not working.
   - Dragging is allowed only where it maps to an action: Backlog to Queued creates a job, and any active card to Rejected asks for a reason. Columns driven by the lifecycle are not drop targets.
   - A job page with a timeline of events and rounds, and each artifact rendered as markdown.
   - Settings get the checks command, timeout, concurrency, check environment, and protected paths, plus a Verify button that shows the gate result on the base branch.

## Tests

- **Lifecycle:** every allowed transition succeeds and writes one event; illegal moves are refused and write nothing; a restart resumes from stored state; a job that is not working always has a wait reason.
- **Gate:** pass, fail, timeout, and output cap; protected paths fail the gate; the child environment contains none of the secret variables (asserted by a synthetic checks script that prints its environment); two parallel gates get different `FACTORY_JOB_SLOT` values.
- **Git:** the token never appears in `.git/config`, remote URLs, events, artifacts, or logs; worktrees are isolated per job and removed after retention; concurrent clone operations on one project are serialized by the lock.
- **Privacy:** a project that turns private pauses its running jobs and refuses new ones; check output never reaches logs.
- **Concurrency:** the scheduler never exceeds the project, machine, or gate limit; two projects with two jobs each run four jobs when the machine limit allows it; a waiting job records which limit holds it; round-robin keeps a busy project from starving another.
- **Web:** board columns and side lane, allowed and refused drags, job timeline, settings form, and the Verify result.

## Definition of Done

- A human can create jobs from issues, run two at once on each of two projects, see each worktree checked out, run the gate, and read the result in the UI.
- Verify proves the checks command passes on the base branch.
- Lint, test, and build pass for every touched project.

## Out of scope

- Agents and hosted models.
- Pushing branches and opening PRs.
- A container per job. Parallel jobs share the factory container and are separated by worktree, non-root user, and environment; decision 0025 records stronger isolation (a container per job without giving the factory the Docker socket) as a later option.
- Network isolation of the checks process. Decision 0025 records this as a known risk.
- Isolation of the checks from the factory's secrets. The checks run as the factory's own user and can read what it can, including its tokens and database URL, so only trusted repositories may be linked. Gate isolation is a prerequisite of SF Stage 4.
