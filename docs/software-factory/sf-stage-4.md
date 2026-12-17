# SF Stage 4 — Builder and Review Rounds

**Goal:** Let an agent implement the spec in the job's worktree, open a draft PR, and loop through the gate and the routed reviewers until the change passes or the round limit is reached.

**Status:** Planned.

**Prerequisites:** SF Stage 3.

## Steps

1. Coding runtimes:
   - An `AgentRuntime` port, `run({ worktree, instructions, model, limits })`, returns a summary, usage, and exit reason.
   - The first adapters drive headless coding agents: Claude Code in print mode and the Codex CLI. Each one lives in `modules/agents/adapters/<runtime>/`. A role's provider decides which runtime runs it.
   - The runtime process runs in the worktree as the non-root user, with the environment allowlist from Stage 2 plus its own provider key only. It never gets the GitHub token. It has no permission to push, and the factory rejects commits outside the job branch.
   - Limits: wall-clock timeout, maximum turns, and the job budget.
2. Builder:
   - Implements the spec and commits on the job branch.
   - Writes `build_notes` (what changed and why, open questions) as an artifact.
   - Edits to protected paths fail the gate (Stage 2).
3. Push and draft PR: the factory, not the runtime, pushes `factory/*` branches with the host token and opens a draft PR with "Closes #n", the spec summary, and a link back to the job.
4. Routing: `RoutingService` picks reviewers from risk and surfaces:
   - code review always;
   - UX and UI reviews on `ui`;
   - security review on `security` or high risk.

   The project settings can turn routing rules off but never remove the code reviewer.

5. Reviewers:
   - Each reviewer reads the diff, the spec, and retrieved evidence, and returns `PASS` or `CHANGES` with findings (zod-validated). The result is stored as a `review_<kind>` artifact for the round.
   - Reviewers run only after the gate passes.
6. Rounds: a failing gate or any `CHANGES` starts a new round, and the builder gets the findings and the checks summary. After `maxRounds` (setting, default 3) the job moves to `needs_human` and the PR is marked ready with the `factory:needs-human` label.
7. Base branch drift: before each round the job branch is rebased on the latest base branch. A conflict sends the builder a conflict-resolution round, which counts against `maxRounds`.
8. Web:
   - The job page shows each round as a row of chips (gate, then each reviewer) with its findings, plus the PR link and diff stats.
   - Settings get `maxRounds`, routing toggles, and the runtime limits.

## Tests

- **Runtime isolation:** the runtime environment has no GitHub token, factory token, or database URL; a commit on another branch or a push attempt by the runtime is detected and fails the round.
- **Push:** only `factory/*` branches are pushed, and the token is never in the remote URL or logs.
- **Routing:** risk and surface combinations map to the expected reviewers; the code reviewer cannot be disabled.
- **Rounds:** gate failure skips reviewers; `CHANGES` starts a new round with findings; the round limit moves the job to `needs_human`.
- **Prompt injection:** a synthetic repository file with instructions to the reviewer does not change the verdict schema or grant new actions.
- **Budget and limits:** timeouts and budget stops are recorded as events and move the job to `needs_human`.
- **Web:** round chips, findings, and the PR link.

## Definition of Done

- A labeled issue in a test repository goes from intake to a draft PR whose gate and reviews pass, or to `needs_human` with the reasons visible.
- Lint, test, and build pass for every touched project.

## Out of scope

- Approving and merging (Stage 5).
- A native tool loop on the provider APIs; the headless runtimes cover building for now.
