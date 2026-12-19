# SF Stage 6 — Live Status and Controls

**Goal:** See what Eddie is doing from anywhere in the app and steer it: a live indicator on every page, a live board, controls on each job, and budgets.

**Status:** Planned.

**Prerequisites:** SF Stage 5.

## Steps

1. Live updates:
   - `GET /factory/events` (SSE) streams job status and wait-reason changes, round results, and new artifacts for all linked projects, with a `projectId` on each event. `GET /factory/projects/:projectId/events` is the same stream filtered to one project.
   - Events carry ids, statuses, and short summaries; the UI fetches full bodies. Reconnect resumes from the last event id.
   - `GET /factory/status` returns the current snapshot the indicator starts from: running and waiting counts per project, the jobs waiting on a human, and the limits in use.
2. Live indicator:
   - An Eddie indicator in the app header, on every page including chat. It shows the number of running jobs with an activity pulse, and a badge with the number of jobs waiting on a human (`needs_info`, `needs_human`, `awaiting_merge`).
   - Its popover lists active jobs (project, issue, step, round, elapsed time, cost so far, wait reason) and links to each job and board.
   - It shows "Eddie offline" when the factory service is down, and is hidden when no project is linked.
   - The web app opens one shared `EventSource` for the whole app, so factory events never compete with chat streams for browser connections.
3. Live board and job page:
   - The project board and a global board (one swimlane per project) update live; cards move between columns as events arrive.
   - The job page shows its events as they happen.
4. Job feedback: `POST /factory/jobs/:id/messages` attaches feedback to a job, stored in `factory_messages` (project id, job id, role `human`, body, time). A job in `needs_human` or `awaiting_merge` with feedback starts a new round, with the feedback as findings for the builder.
5. Controls: Run now, Pause, Resume, Reject (with a reason posted on the issue), Retry from a step (intake, spec, or build), and Cancel. Each is a route that goes through `JobLifecycleService`, and the board's drags call the same routes.
6. Budgets: a monthly project budget and a monthly machine budget (settings) stop new jobs when reached, with `budget_reached`, and let running ones finish their current step. Both read the usage ledger.
7. Notifications: in-app only, through the indicator.

## Tests

- **SSE:** the global stream carries events of every linked project and the project stream only its own; reconnect resumes from the last event id; events carry no artifact bodies, issue text, or code.
- **Indicator:** counts match the status snapshot and follow events; offline and hidden states; one `EventSource` is open however many pages subscribe.
- **Controls:** each control goes through the lifecycle checks (a rejected job cannot be resumed, a private project cannot start jobs); a refused drag changes nothing.
- **Budgets:** the monthly project and machine budgets stop new jobs and let running ones finish their current step.
- **Logs:** feedback bodies are never logged.
- **Web:** header indicator on chat and project pages, popover, live board movement, global board, and controls.

## Definition of Done

- From the chat page, the header shows how many jobs Eddie is running and how many wait on the user, and one click opens the job.
- Cards move across the board live, and every control works from the UI.
- Lint, test, and build pass for every touched project.

## Out of scope

- The conversation with Eddie (Stage 7) and the dashboards (Stage 8).
- Email, Slack, or other outbound notifications.
- Multi-user accounts and permissions inside the factory.
