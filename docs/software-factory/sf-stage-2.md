# SF Stage 2 — Jobs, Worktrees, and the Gate

**Goal:** Turn a factory issue into a job with a recorded lifecycle, give it its own git worktree, and run the project's checks there. Agents come in Stage 3; here a human starts jobs and the gate runs on the base branch and on job branches.

**Status:** Planned.

**Prerequisites:** SF Stage 1, decision 0025.

## Steps

1. Schema (`apps/factory`):
   - `factory_jobs`: project id, issue number, issue title, status, risk, surfaces, branch, PR number, settings snapshot (JSON), timestamps. One active job per issue (partial unique index).
   - Status values (CHECK): `queued`, `intake`, `needs_info`, `spec`, `build`, `gate`, `review`, `approve`, `awaiting_merge`, `needs_human`, `merged`, `closed`, `rejected`, `failed`, `paused`.
   - `factory_job_events`: job id, from status, to status, actor (`human`, `system`, or an agent role), reason code, short note, time. It's append-only.
   - `factory_rounds`: job id, round number, gate result (`pass`, `fail`, `error`), started and finished times.
   - `factory_artifacts`: job id, optional round, kind (`checks` in this stage), verdict, body (markdown), timestamps.
2. Job state machine:
   - `JobLifecycleService` is the only writer of `factory_jobs.status`. It checks each move against a table of allowed transitions, writes the event in the same transaction, and refuses anything else.
   - Resuming after a restart reads the jobs and their last event. Nothing is kept only in memory.
3. Project settings, part 1:
   - `factory_project_settings`: concurrency (default 1), checks command, check timeout, protected paths (globs), worktree retention.
   - `GET` and `PUT /factory/projects/:projectId/settings`. A job copies the effective settings into its snapshot when it starts.
4. Repository and worktrees:
   - A `factory-work` volume holds one clone per linked project and one worktree per job under it, on branch `factory/<issue>-<slug>`.
   - Git authenticates through `GIT_ASKPASS` with the host token. The token is never written into a remote URL, `.git/config`, or a log.
   - Fetch before each job; worktrees are removed when a job ends, after the retention setting.
5. Gate:
   - `GateService` runs the checks command in a worktree as a child process. It uses a non-root user, the worktree as working directory, a timeout, and an output cap.
   - The child's environment is an allowlist: `PATH`, `HOME`, locale, and project-declared variables. GitHub tokens, provider keys, the factory token, and `FACTORY_DATABASE_URL` are never passed.
   - The result and the capped output are stored as a `checks` artifact. The output is never written to logs; logs carry job id, exit code, and duration.
   - A protected-path check fails the gate when the diff against the base branch touches a protected glob.
6. Routes:
   - `POST /factory/projects/:projectId/verify` runs the gate on the base branch, to prove the checks command works.
   - `POST /factory/projects/:projectId/jobs` `{ issueNumber }` creates a `queued` job.
   - `POST /factory/jobs/:id/gate` runs the gate on the job branch (manual in this stage).
   - `POST /factory/jobs/:id/pause`, `/resume`, `/reject` `{ reason }`.
   - `GET /factory/projects/:projectId/jobs` and `GET /factory/jobs/:id` return the job, events, rounds, and artifacts.
7. Scheduler: a polling loop picks `queued` jobs up to the project's concurrency, skips projects that are not public, and pauses their running jobs with `project-not-public`.
8. Web:
   - A board with one column per status group (queued, in progress, waiting on a human, done).
   - A job page with a timeline of events and rounds, and each artifact rendered as markdown.
   - Settings get the checks command, timeout, concurrency, and protected paths, plus a Verify button that shows the gate result on the base branch.

## Tests

- **Lifecycle:** every allowed transition succeeds and writes one event; illegal moves are refused and write nothing; a restart resumes from stored state.
- **Gate:** pass, fail, timeout, and output cap; protected paths fail the gate; the child environment contains none of the secret variables (asserted by a synthetic checks script that prints its environment).
- **Git:** the token never appears in `.git/config`, remote URLs, events, artifacts, or logs; worktrees are isolated per job and removed after retention.
- **Privacy:** a project that turns private pauses its running jobs and refuses new ones; check output never reaches logs.
- **Concurrency:** the scheduler never runs more jobs than the project setting allows.
- **Web:** board grouping, job timeline, settings form, and the Verify result.

## Definition of Done

- A human can create a job from an issue, see its worktree checked out, run the gate, and read the result in the UI.
- Verify proves the checks command passes on the base branch.
- Lint, test, and build pass for every touched project.

## Out of scope

- Agents and hosted models.
- Pushing branches and opening PRs.
- Network isolation of the checks process. Decision 0025 records this as a known risk; the factory only runs on public projects, and the environment allowlist keeps secrets out of reach.
