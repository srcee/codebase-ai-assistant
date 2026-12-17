# SF Stage 6 — Talking to the Factory

**Goal:** Control the factory from the UI the way the reference controls it from a terminal: ask about jobs, give feedback to a running job, file a new feature, and see progress live.

**Status:** Planned.

**Prerequisites:** SF Stage 5.

## Steps

1. Schema: `factory_messages` stores the project id, an optional job id, the role (`human` or `factory`), the body, any actions taken, and a timestamp.
2. Live updates: `GET /factory/projects/:projectId/events` (SSE) streams job status changes, round results, and new artifacts and messages. It sends ids and short summaries; the UI fetches the full bodies.
3. Factory conversation:
   - `POST /factory/projects/:projectId/messages` sends a message to the project's factory. It uses the project's `intake` role model, with the job list, recent events, and retrieved evidence as quoted context.
   - Its reply may propose actions from a closed list: create an issue with the factory label, reject a job, pause or resume a job, re-run a job, add feedback to a job.
   - Every proposed action needs a confirmation click in the UI, and the factory runs it through the same services and checks as the matching route.
4. Job conversation: `POST /factory/jobs/:id/messages` attaches feedback to a job. A job in `needs_human` or `awaiting_merge` with feedback starts a new round, with the feedback as findings for the builder.
5. Controls: Run now, Pause, Resume, Reject (with a reason posted on the issue), Retry from a step (intake, spec, or build), and Cancel. Each is a route that goes through `JobLifecycleService`.
6. Costs and budgets:
   - A project overview shows spend per job, per role, and per model over time.
   - A monthly project budget (setting) stops new jobs when it's reached.
7. Notifications: in-app only. A badge counts jobs waiting on a human (`needs_info`, `needs_human`, `awaiting_merge`).
8. Web:
   - A chat panel on the Factory tab and on each job page.
   - The board updates live.
   - The job page shows its events as they happen.

## Tests

- **Actions:** the closed action list is enforced; no action runs without confirmation; actions go through the same checks as routes (a rejected job cannot be resumed, a private project cannot start jobs).
- **Prompt injection:** a message or a quoted issue that asks for an action outside the list, or for secrets, gets no action and no secret in the reply.
- **SSE:** reconnect resumes from the last event id; events carry no artifact bodies, issue text, or code.
- **Budgets:** the monthly budget stops new jobs and lets running ones finish their current step.
- **Logs:** message bodies are never logged.
- **Web:** chat with action confirmation, live board, controls, and cost views.

## Definition of Done

- Everything the reference does through `/factory` commands can be done from the UI: run, ask, give feedback, reject, and file a feature.
- Lint, test, and build pass for every touched project.

## Out of scope

- Email, Slack, or other outbound notifications.
- Multi-user accounts and permissions inside the factory.
