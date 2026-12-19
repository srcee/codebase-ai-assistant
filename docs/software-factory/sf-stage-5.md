# SF Stage 5 — Approval, Merge Policies, and PR Watching

**Goal:** Finish the loop. An approver decides on each passing job, each project chooses how far the factory may go (merge itself, stop at a ready PR, or stop at a draft), and the factory notices what humans do with its PRs.

**Status:** Planned.

**Prerequisites:** SF Stage 4.

## Steps

1. Approver: it reads the spec, the final diff, all round artifacts, and the gate result, and returns `APPROVE` or `ESCALATE` with reasons. The result is stored as an `approval` artifact.
2. Merge policy (setting, snapshotted per job):
   - `auto_merge`: on `APPROVE` the factory rebases, runs the gate again, and merges through the GitHub API with the project's merge method (`squash`, `merge`, or `rebase`). If branch protection refuses the merge, the job falls back to `awaiting_merge` with the reason.
   - `pr_final` (default): on `APPROVE` the factory marks the PR ready, adds the `factory:approved` label, and moves the job to `awaiting_merge`. The factory never merges.
   - `draft_only`: the PR stays a draft, the approval is posted as a comment, and the job moves to `awaiting_merge`.
   - `ESCALATE` always moves the job to `needs_human` with the PR ready and the `factory:needs-human` label.
3. PR watcher: a polling loop (interval setting, default 60 seconds) checks the PRs of jobs in `awaiting_merge` and `needs_human`:
   - merged by anyone: the job moves to `merged` and the worktree is scheduled for removal;
   - closed without merge: the job moves to `closed`;
   - new review comments or "changes requested" from a human: when `followHumanReviews` is on, the comments become findings for a new round, which counts against `maxRounds`;
   - the issue is closed by a human: running jobs for it stop and move to `closed`.
4. Rate limits: the watcher and GitHub adapter respect `Retry-After` and secondary rate limits, and back off per host.
5. Labels: `POST /factory/projects/:projectId/labels` creates the factory labels on the repository (`factory`, `factory:approved`, `factory:needs-human`, `factory:needs-info`) if they are missing.
6. Web:
   - Settings get the merge policy, merge method, watcher interval, and `followHumanReviews`.
   - The board's Awaiting merge column fills, and cards there show the PR's state.
   - The job page shows the approval and the PR's live state.

## Tests

- **Policies:** each policy for `APPROVE` and `ESCALATE`; `auto_merge` never merges without a passing gate after the final rebase; `pr_final` and `draft_only` never call the merge API (asserted against the fake GitHub server).
- **Branch protection:** a refused merge falls back to `awaiting_merge`.
- **Watcher:** merged, closed, changes requested, and closed issue each produce the right transition once, including after a restart.
- **Rate limits:** backoff on `403` and `429` with `Retry-After`.
- **Snapshot:** changing the merge policy does not affect running jobs.
- **Web:** policy settings and the Awaiting merge column.

## Definition of Done

- With `pr_final`, a job ends at a ready PR, and merging it by hand on github.com or github.tools.sap moves the job to `merged` without any action in the factory.
- With `auto_merge`, an approved job merges itself, unless branch protection refuses.
- Lint, test, and build pass for every touched project.

## Out of scope

- Webhooks and GitHub Apps.
- Deployments after merge.
