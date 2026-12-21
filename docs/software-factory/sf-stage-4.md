# SF Stage 4 — Builder and Review Rounds

**Goal:** Let an agent implement the spec in the job's worktree, open a draft PR, and loop through the gate and the routed reviewers until the change passes or the round limit is reached.

**Status:** Implemented: runner container, factory credential and retrieval tokens, Claude Code and Codex runtimes, builder, push and draft pull request, routing, reviewers, rounds, rebase, memory, and the web UI. The Docker image build and an end-to-end run with a real coding agent were not exercised in the implementing session; run the manual Definition of Done check before relying on it. Codex is pinned to 0.46.0 because newer versions only speak the responses API. Codex 0.46.0 has no turn or cost cap, so a Codex builder is bounded by the wall-clock timeout and the job budget is checked between runs; the max-turns setting applies to Claude Code only.

**Prerequisites:** SF Stage 3, and gate isolation. From this stage agents write code from issue text that anyone can submit, and the gate runs that code. Before it does, the checks must run in a runner container (later one per job) that holds no GitHub token, factory token, assistant API token, or database URL. In Stage 2 the checks run as the factory's own user, which is acceptable only because a human links trusted repositories.

## Steps

1. Coding runtimes:
   - An `AgentRuntime` port, `run({ worktree, instructions, model, limits })`, returns a summary, usage, and exit reason.
   - The first adapters drive headless coding agents: Claude Code in print mode and the Codex CLI. Each one lives in `modules/agents/adapters/<runtime>/`.
   - Each runtime declares the protocols it can drive: Claude Code drives `anthropic-messages`, and the Codex CLI drives `openai-chat` through a custom provider. A role's connection decides which runtime runs it, and settings offer only valid pairs.
   - The runtime gets its connection from the factory, never from the user's shell or the user's own runtime settings: base URL, key, and model are passed through the runtime's own variables (for Claude Code, `ANTHROPIC_BASE_URL`, its token variable, and `ANTHROPIC_MODEL`; for Codex, a generated provider config inside the job's temporary home). With Hyperspace this is the same proxy the user's own Claude Code uses.
   - The runtime process runs in the worktree as the non-root user, with the environment allowlist from Stage 2 plus its own connection only. It never gets the GitHub token. It has no permission to push, and the factory rejects commits outside the job branch.
   - Usage: each run writes `factory_usage` rows from the runtime's own report (Claude Code's JSON output, Codex's token counts). A run that reports no usage is recorded with `outcome = error` and estimated from the transcript size, flagged `cost_estimated`.
   - Limits: wall-clock timeout, maximum turns, and the job budget.
2. Retrieval inside the runtime:
   - The runtime gets the `codebase-ai` MCP server (decision 0018) so it can search, grep, and read the project's indexed code and documentation, including sources beyond the job's repository.
   - It uses a token limited to the job's project and to the read-only retrieval routes, valid for the job's lifetime. The API issues it through a new route, `POST /retrieve/tokens` `{ projectId, ttlSeconds }`, which needs the factory's own API token and refuses projects that are not public. The runtime never receives the main API token or the factory token.
   - The worktree is the source of truth for the repository's code; retrieval is context, because the index can lag behind the base branch.
3. Memory from past jobs: the builder and the reviewers get, as quoted evidence, findings and fixes from earlier merged jobs of the same project that touched the same files, read from the factory's own artifacts. Rejected and closed jobs are never used.
4. Builder:
   - Implements the spec and commits on the job branch.
   - Writes `build_notes` (what changed and why, open questions) as an artifact.
   - Edits to protected paths fail the gate (Stage 2).
5. Push and draft PR: the factory, not the runtime, pushes `factory/*` branches with the host token and opens a draft PR with "Closes #n", the spec summary, and a link back to the job.
6. Routing: `RoutingService` picks reviewers from risk and surfaces:
   - code review always;
   - UX and UI reviews on `ui`;
   - security review on `security` or high risk.

   The project settings can turn routing rules off but never remove the code reviewer.

7. Reviewers:
   - Each reviewer reads the diff, the spec, retrieved evidence, and the memory from past jobs, and returns `PASS` or `CHANGES` with findings (zod-validated). The result is stored as a `review_<kind>` artifact for the round.
   - Reviewers run only after the gate passes.
8. Rounds: a failing gate or any `CHANGES` starts a new round, and the builder gets the findings and the checks summary. After `maxRounds` (setting, default 3) the job moves to `needs_human` with `round_limit`, and the PR is marked ready with the `factory:needs-human` label.
9. Base branch drift: before each round the job branch is rebased on the latest base branch, under the project clone lock. Parallel jobs of one project meet here: a conflict with work merged by a sibling job sends the builder a conflict-resolution round, which counts against `maxRounds`.
10. Web:
    - The job page shows each round as a row of chips (gate, then each reviewer) with its findings, plus the PR link and diff stats.
    - Settings get `maxRounds`, routing toggles, the runtime limits, and the runtime picked for each builder connection.

## Tests

- **Runtime isolation:** the runtime environment has no GitHub token, factory token, main API token, or database URL; a commit on another branch or a push attempt by the runtime is detected and fails the round.
- **Runtime connections:** a runtime gets only its role's connection; the user's own runtime settings are not read; an invalid runtime and protocol pair is refused in settings; usage from the runtime's report lands in the ledger.
- **Retrieval token:** the runtime's MCP token reaches only the retrieval routes of the job's project and stops working when the job ends; `POST /retrieve/tokens` refuses private projects and callers without the factory token.
- **Memory:** only merged jobs of the same project feed the builder and reviewers.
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
- A native tool loop on the provider APIs for building; the headless runtimes cover it. Stage 7 adds a small tool loop for the orchestrator only.
