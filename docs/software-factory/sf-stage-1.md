# SF Stage 1 — Factory Foundation and Issue Queue

**Goal:** Stand up the software factory as its own app next to the assistant. Link it to public projects, connect each one to a repository on github.com or github.tools.sap, and show the queue of factory issues in the web UI. No agents, no code execution, and no writes to GitHub yet.

**Status:** Implemented. The requested `.env.example` edit remains blocked by the organization content-exclusion policy; `npm start` generates local `change-me` token placeholders.

**Prerequisites:** Stage 21 (projects as the privacy boundary, retrieval routes, MCP server), decisions 0007, 0016, 0018, and 0019.

## The software factory

The factory works through GitHub issues of a public project. Agents decide whether an issue is worth building, write a spec, build it in a git worktree, run the project's checks, review the change, and open a pull request. Depending on the project's merge policy, the factory merges the PR itself or hands it to a human. Several issues run at once, on one project and across projects, each in its own worktree. Every model call is costed, and what the factory learns flows back into the project's knowledge.

**Eddie** (the cheerful shipboard computer of the Heart of Gold in _The Hitchhiker's Guide to the Galaxy_) is its name in the UI's Heart of Gold theme: "I have Eddie working on it". The Plain theme calls it Software factory, and the UI shows public projects as Galaxy projects and private ones as Earth projects ([Stage 25](../stage-25.md)). Docs say "factory", "public", and "private"; code, env variables, routes, tables, and file names keep `factory`.

It ships in ten stages:

1. **Foundation and issue queue** (this document).
2. **Jobs, worktrees, concurrency, and the gate** ([sf-stage-2.md](sf-stage-2.md)).
3. **Model connections, usage, intake, and spec** ([sf-stage-3.md](sf-stage-3.md)).
4. **Builder and review rounds** ([sf-stage-4.md](sf-stage-4.md)).
5. **Approval, merge policies, and PR watching** ([sf-stage-5.md](sf-stage-5.md)).
6. **Live status and controls** ([sf-stage-6.md](sf-stage-6.md)).
7. **Talking to Eddie** ([sf-stage-7.md](sf-stage-7.md)).
8. **Dashboards** ([sf-stage-8.md](sf-stage-8.md)).
9. **Knowledge loop** ([sf-stage-9.md](sf-stage-9.md)).
10. **Learning loop** ([sf-stage-10.md](sf-stage-10.md)).

## Architecture

- **Separate runtime.** `apps/factory` is a NestJS app in its own container. It runs repository code, writes to git, and calls GitHub and hosted models, so it is kept apart from `apps/api`, which stays read-only and loopback-only. The rules in `.github/copilot-instructions.md` for `apps/api` do not change.
- **Own database.** A `factory` database on the same Postgres server, reached with its own role. The factory never gets the API's connection string, so code it runs cannot read private chunks.
- **Public projects only.** The factory learns which projects exist from `GET /retrieve/scopes`, which lists only public projects and answers `404` while `EXTERNAL_DISCLOSURE_ENABLED=false`. It stores the assistant project id as an opaque reference, with no foreign key across databases.
- **Fixed egress allowlist.** The factory reaches only the configured GitHub hosts, the configured model connections (Stage 3), and the loopback API. A model connection may be a loopback gateway on the same machine, such as the Hyperspace proxy. The web UI picks among configured hosts and connections and can never add one.
- **Per machine configuration.** Each machine runs its own factory and database, so a work laptop can use Hyperspace while a personal laptop uses Anthropic or OpenRouter. Projects choose among the connections their machine has.
- **Same web app.** `apps/web` shows an Eddie tab on public projects only. It calls the factory API through the same proxy and token scheme as the assistant API.

## Steps

1. Write decision 0025, "Software factory", covering the separate runtime, the separate database and role, the public-only rule, the egress allowlist (including loopback model gateways), model connections and protocols, concurrency limits, the usage ledger, the orchestrator's tool boundary, the rule that learned content changes agent behavior only through human-approved changes, secrets handling, and the known risks of running repository code. Link it from the project context and the README.
2. App skeleton:
   - `apps/factory` (NestJS) with health routes, the loopback and token guards from decision 0007 (its own token file), and zod-validated configuration.
   - Development: listens on `127.0.0.1:3100`, and the Vite dev server proxies `/factory-api` to it.
   - Docker: a `factory` service in `docker-compose.app.yml`, and nginx proxies `/factory-api` and adds the token, like `/api`.
3. Database:
   - A `factory` database and role, created by the Postgres init script. `FACTORY_DATABASE_URL` is used only by the factory.
   - Drizzle schema inside `apps/factory` (no other app uses it), one folder per table, the same conventions as `libs/server/database`, with its own `drizzle-kit` config and migrations.
   - `factory_projects`: assistant project id (unique), GitHub host id, owner, repo, base branch, issue label (default `factory`), enabled flag, timestamps.
4. GitHub hosts:
   - `FACTORY_GITHUB_HOSTS` (zod-validated JSON) lists each host's `id`, `label`, `webUrl`, `apiUrl`, and `tokenEnv`. For example, `github-com` uses `https://api.github.com`, and `github-tools-sap` uses `https://github.tools.sap/api/v3`.
   - Tokens are read from the named env variables and are never returned, logged, or included in error messages.
   - A `GitHubClient` port with one REST adapter, used for every host. Its HTTP client accepts only origins from `FACTORY_GITHUB_HOSTS` and the loopback API, and lint keeps `fetch` out of the rest of the app.
   - `.env.example` gets both hosts, with `change-me` tokens.
5. Project link:
   - `GET /factory/projects` merges `GET /retrieve/scopes` with `factory_projects`.
   - `PUT /factory/projects/:projectId` `{ hostId, owner, repo, baseBranch, label }` checks that the project is public, the host is configured, and the token can read the repository.
   - `DELETE /factory/projects/:projectId` unlinks the project.
   - The project's privacy is checked on every request and on every scheduler tick. A project that is no longer listed as public is reported as `project-not-public`, and the factory touches nothing.
6. Issue queue:
   - `GET /factory/projects/:projectId/issues` lists the repository's open issues with the factory label (number, title, author, labels, URL, updated time). It's read-only.
   - Issue bodies are not stored in this stage.
7. Web:
   - An Eddie tab on public project pages. It's hidden for private projects and shows "Eddie unavailable" when the factory service is down.
   - A Settings section to link the repository: host picker, owner, repo, base branch, and label. A token check shows "token configured" and "repository readable", never the token.
   - A Queue view that lists the labeled issues, each linking to GitHub.
8. Update the README with the factory service, its env variables, the `factory` database, and both GitHub hosts. Note that github.tools.sap needs the SAP network or VPN, and possibly the corporate proxy and CA bundle.

## Tests

- **Config:** host list validation; an unknown `tokenEnv` or a missing token marks the host unavailable without failing startup; non-HTTPS host URLs are refused.
- **Egress:** the factory HTTP client refuses origins outside the host list and the loopback API.
- **Secrets:** tokens never appear in responses, logs, or errors, including GitHub `401` and `404` responses.
- **Privacy:** linking a private or unknown project gives `403` with a fixed message; a linked project that turns private is reported as `project-not-public`; with `EXTERNAL_DISCLOSURE_ENABLED=false`, every factory project route reports the factory as unavailable.
- **Isolation:** the factory config schema has no field for the assistant database URL, and the factory role has no grants on the assistant database.
- **GitHub adapter:** github.com and GitHub Enterprise base URLs, pagination, and filtering by label, against a fake server.
- **Web:** the Eddie tab appears only for public projects; the link form; the token status; the queue list.

## Definition of Done

- Decision 0025 accepted; the README and project context describe the factory and its boundaries.
- With default settings the factory reports itself unavailable and makes no outbound calls.
- A public project can be linked to a repository on either host, and its factory issues appear in the UI.
- Lint, test, and build pass for `factory`, `web`, and every touched lib.

## Out of scope

- Jobs, worktrees, checks, agents, and any write to GitHub.
- Hosted model providers.
- Webhooks; the factory runs on a local machine and polls.
