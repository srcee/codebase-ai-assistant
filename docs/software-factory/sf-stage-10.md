# SF Stage 10 — Learning Loop

**Goal:** Make Eddie improve with use. Measure every configuration on real outcomes, use merged work as ground truth for retrieval, and turn recurring problems into proposals that a human approves. Eddie never changes its own instructions on its own.

**Status:** Planned.

**Prerequisites:** SF Stage 9.

## Steps

1. Outcome signals: for every job, compute and store first-pass gate result, rounds, needs-human, human changes requested after approval, cost, and lead time. The PR watcher also follows merged PRs for `followUpWindowDays` (setting, default 14) and records a revert of the PR, or a new issue labeled `bug` that links it, as a late failure.
2. Configuration comparison: a dashboard panel groups outcomes by role, connection, model, and prompt version (from the job snapshots), with sample sizes. Below a minimum sample (setting) it shows the numbers but names no winner.
3. Retrieval recall from merged work:
   - For each merged job, compare the files the PR changed with the spec's files likely touched and with the paths of the evidence retrieved for it (Stage 3). Store recall at k per job.
   - The jobs and their changed paths form a labeled set for retrieval recall evaluation ([improvement 023](../local/improvements/023-retrieval-recall-evaluation.md)) and for similar changes ([improvement 021](../local/improvements/021-mcp-similar-changes.md)). The set holds issue titles and paths only and stays in its project.
   - A dashboard panel shows recall per project over time and lists the jobs with the lowest recall.
4. Golden set and replay:
   - The user marks merged jobs as golden.
   - `POST /factory/evaluations` `{ projectId, role, connectionId, model, promptVersion }` replays intake or the spec writer on the golden jobs from their stored inputs and compares the result with what was built: intake verdict agreement and spec files against changed files.
   - Builder replays are optional and limited in count. They run in throwaway worktrees at the original base commit, take a job slot, and are never pushed.
   - Results go to `factory_evaluations`; their cost goes to the usage ledger with an evaluation id. This extends the idea of the chat evaluation report ([improvement 011](../local/improvements/011-chat-evaluation-report.md)) to the factory.
5. Shadow runs: a per-role `shadowSampleRate` (default 0) runs an alternative connection and model on a sample of live intake, spec, and review calls. Shadow results are stored for comparison and never affect the job.
6. Retrospective:
   - Weekly (setting) or on request ("Eddie, run a retrospective"), per project and globally, through the Stage 7 tools and the outcome data.
   - It reports the top causes of failure (gate errors grouped by check, review findings grouped by kind, time per wait reason), knowledge gaps (low retrieval scores, repeated `NEEDS_INFO` topics), model and routing suggestions from evaluations and shadow runs, and limit or budget suggestions from the load panel.
   - Stored as a `retrospective` artifact of the project, with each finding linked to the jobs behind it.
7. Proposals:
   - Each finding comes with a proposed action from the Stage 7 list, or one of two new ones: switch a role's connection or model, or create a factory issue that adds or changes a rule in the repository's agent instructions (`AGENTS.md`, `.github/copilot-instructions.md`, or a configured path) or its documentation.
   - A rule change goes through a normal job with merge policy fixed to `pr_final`, so it is reviewed, versioned in the repository, and indexed for every tool that reads the repository.
   - Nothing changes prompts, rules, or settings without a confirmed action or a human-merged PR. Prompts in code change only through ordinary development.
8. Eddie working on this repository: `codebase-ai-assistant` can be a linked public project. For the project named in `FACTORY_SELF_PROJECT_ID`, the merge policy is fixed to `pr_final`, and these protected paths are always enforced, whatever the project settings say: the privacy module, egress clients, lint configuration, the factory's own modules and prompts, `.github/`, and migrations.
9. Web:
   - Dashboard panels for configurations and retrieval recall.
   - An Evaluations view: mark golden jobs, start a replay, compare results.
   - A Retrospectives view with proposal cards (Confirm, Dismiss), also reachable from the Eddie chat.

## Tests

- **Outcomes:** signals for each job end state; a revert or a linked bug issue within the window is recorded once, against the fake GitHub server.
- **Recall:** recall at k from fixture PR files, spec files, and evidence paths; jobs without evidence are skipped, not counted as zero.
- **Replay:** never pushes, never changes a live job, takes a job slot, and writes ledger rows with the evaluation id.
- **Shadow:** shadow results never change a job's verdict, artifacts, or GitHub state.
- **Comparison:** below the minimum sample no winner is named.
- **Proposals:** nothing runs without confirmation; rule changes always run as `pr_final` jobs.
- **Self project:** the forced merge policy and protected paths cannot be turned off through settings or Eddie's actions.
- **Prompt injection:** findings and lessons quoted in a retrospective cannot add actions outside the list.
- **Privacy:** labeled sets and evaluation results stay in their project; the global retrospective follows the Stage 7 host rules.
- **Web:** comparison and recall panels, evaluations, and retrospective proposals.

## Definition of Done

- A retrospective names the top failure causes with linked jobs and proposes changes; a confirmed rule change arrives as a PR to the repository.
- Replaying the golden set with a different model for intake or the spec writer shows agreement, recall, and cost side by side.
- Retrieval recall per project is visible and feeds the retrieval evaluation.
- Lint, test, and build pass for every touched project.

## Out of scope

- Automatic prompt tuning and model fine-tuning.
- Applying proposals without a human.
- Learning across projects. It may come later for public projects that both opt in and whose hosts allow the same connection.
