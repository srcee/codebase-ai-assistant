# SF Stage 7 — Talking to Eddie

**Goal:** Ask Eddie about its work in plain language, per project or across all projects: the status of an issue, why a job is stuck, how many issues were resolved today, what something cost. Let it propose actions that run only after a confirmation click.

**Status:** Planned.

**Prerequisites:** SF Stage 6.

## Steps

1. Schema:
   - `factory_conversations`: scope (`project` with a project id, or `global`), title, timestamps.
   - `factory_messages` (from Stage 6) gets a conversation id, the role `Eddie`, the tool calls made for a reply (tool names and arguments), and the actions it proposed with their state (`proposed`, `confirmed`, `dismissed`, `failed`).
2. One orchestrator, two scopes:
   - A project conversation sees one project. The global conversation sees every linked public project. Both run in the same `OrchestratorService`; the scope only decides what the tools can read. There is no separate orchestrator of orchestrators.
   - A project conversation uses the new role `orchestrator` in `factory_role_models` (falling back to the project default). The global conversation uses `FACTORY_ORCHESTRATOR_CONNECTION` and `FACTORY_ORCHESTRATOR_MODEL`.
   - The global scope includes only projects whose GitHub host allows the orchestrator's connection. The reply says how many projects were left out and why, and never quotes their data.
   - Every reply writes `factory_usage` rows with role `orchestrator` and no job id.
3. Tool loop:
   - A small native tool loop on `ModelClient`; both protocol adapters gain tool calling. This is the only tool loop outside the coding runtimes.
   - Read-only query tools, each a typed function over factory services, scoped in SQL to the conversation's projects:
     - `get_job`: by job id or issue number, with status, wait reason, step, round, PR, and cost so far.
     - `list_jobs`: filtered by status, wait reason, project, and period.
     - `explain_wait`: the job's status and wait reason, the limit, budget, connection, or human it waits on, its last events and error codes, and its time in the current step.
     - `stats`: jobs started, merged, rejected, and escalated, median lead time, and rounds, for a period and project.
     - `costs`: totals from the usage ledger for a period, project, or job, grouped by role, model, connection, or job.
     - `search_evidence`: `POST /retrieve` for a project in scope.
   - Numbers in a reply come from tool results. The prompt forbids computing totals the tools did not return, and the UI can show the tool results behind every reply.
   - Limits per message: tool calls, wall-clock time, and cost.
4. Actions:
   - A reply may propose actions from a closed list: create an issue with the factory label, run, pause, resume, reject with a reason, retry from a step, add feedback to a job, and change one of these settings: concurrency, `maxRounds`, routing toggles, budgets, `autoStart`.
   - Nothing runs without a confirmation click. A confirmed action goes through the same route, services, and checks as the matching control.
5. Data and injection: job titles, issue text, artifacts, and evidence reach the model only as tool results quoted between boundary tokens with the untrusted-content notice.
6. Routes:
   - `POST /factory/conversations` `{ scope, projectId? }` and `GET /factory/conversations`.
   - `POST /factory/conversations/:id/messages` streams the reply over SSE.
   - `POST /factory/actions/:id/confirm` and `/dismiss`.
7. Eddie's voice:
   - The message route accepts an optional `persona` (`none` or `eddie`, default `none`), following the persona rules of [Stage 25](../stage-25.md): a server-held instruction from a closed list, in the system prompt only, changing tone and never facts, numbers, tool results, or proposed actions.
   - Eddie's voice applies to conversation replies only. GitHub comments, PR text, specs, reviews, artifacts, and exports stay neutral.
   - Each reply stores the persona it was written with.
8. Web:
   - A chat panel on the Eddie tab (project scope) and an Eddie page (global scope) opened from the header indicator.
   - "Ask Eddie" on a job page starts a project conversation about that job.
   - Proposed actions render as cards with Confirm and Dismiss. "Show data" expands the tool results behind a reply as tables.
   - In the Heart of Gold theme, an "Eddie's voice" toggle, stored in `localStorage` and sent with each message.

## Tests

- **Scope:** a project conversation's tools never return another project's jobs, costs, or evidence; the global scope leaves out projects whose host disallows the orchestrator's connection and says so.
- **Numbers:** counts and costs in replies match the tool results, which match the ledger and job tables (against fixture data).
- **Explain wait:** each wait reason produces an explanation naming its cause (limit, connection, budget, author, merge, round limit).
- **Actions:** the closed action list is enforced; no action runs without confirmation; confirmed actions go through the same checks as routes (a rejected job cannot be resumed, a private project cannot start jobs).
- **Prompt injection:** a message or a quoted issue that asks for an action outside the list, or for secrets, gets no action and no secret in the reply.
- **Limits and usage:** the per-message tool, time, and cost limits stop the loop; every reply writes orchestrator usage rows.
- **Logs:** message bodies and tool results are never logged.
- **Voice:** with `eddie`, the same questions give the same numbers, tool calls, and proposed actions as with `none`; an unknown persona id or persona text is rejected; GitHub writes never carry the voice.
- **Web:** project and global chat, Ask Eddie from a job, action cards, and Show data.

## Definition of Done

- Eddie answers, from stored data: "What is the status of #123?", "Why is #123 stuck?", "How many issues did you resolve today?", "What did #123 cost, and which model spent most?", in a project and globally.
- An action proposed by Eddie runs only after confirmation and appears on the board.
- Lint, test, and build pass for every touched project.

## Out of scope

- Actions without confirmation, and actions outside the list.
- Scheduled reports and improvement proposals (Stage 10).
