<div align="center">

# Codebase AI Assistant

**Ask questions about your code and docs. Get answers with citations. Nothing leaves your machine.**

A local-first RAG assistant that indexes your repositories and product documentation,<br/>
then answers in natural language with links to the exact file, line range, or section.

![100% local](https://img.shields.io/badge/data-100%25%20local-2ea44f?style=for-the-badge&logo=lock&logoColor=white)
![Ollama](https://img.shields.io/badge/Ollama-local%20LLM-000000?style=for-the-badge&logo=ollama&logoColor=white)
![Docker](https://img.shields.io/badge/one%20command-npm%20start-2496ED?style=for-the-badge&logo=docker&logoColor=white)

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![NestJS](https://img.shields.io/badge/NestJS-E0234E?style=flat-square&logo=nestjs&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![Vite](https://img.shields.io/badge/Vite-646CFF?style=flat-square&logo=vite&logoColor=white)
![Mantine](https://img.shields.io/badge/Mantine-339AF0?style=flat-square&logo=mantine&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL%20%2B%20pgvector-4169E1?style=flat-square&logo=postgresql&logoColor=white)
![Drizzle](https://img.shields.io/badge/Drizzle%20ORM-C5F74F?style=flat-square&logo=drizzle&logoColor=black)
![Nx](https://img.shields.io/badge/Nx-143055?style=flat-square&logo=nx&logoColor=white)

[Quick start](#-quick-start) · [Features](#-features) · [How it works](#-how-it-works) · [Privacy](#-privacy-by-design) · [Developer guide](#-developer-guide)

</div>

---

## 🚀 Quick start

You need [Docker](https://docs.docker.com/get-docker/), [Node.js 22+](https://nodejs.org), and [Ollama](https://ollama.com/download).

**1. Pull the models** (once)

```bash
ollama pull bge-m3              # embeddings
ollama pull qwen2.5-coder:7b    # chat, about 8 GB of RAM or VRAM
```

**2. Clone and start**

```bash
git clone https://github.com/srcee/codebase-ai-assistant.git
cd codebase-ai-assistant
npm start
```

**3. Open http://localhost:28731**, create a project, and add a repository or documentation folder under your home directory to it by pasting its path, for example `C:\Users\you\projects\my-app` or `~/projects/my-app`.

> [!TIP]
> Prefer a smaller or different chat model? Pull it, then set `CHAT_MODEL` in `.env` (created on the first run). `npm start` lists your installed models if the configured one is missing.

`npm start` checks that Docker and Ollama are running and the models are pulled, creates `.env` with random database passwords, builds the images, provisions both databases, runs the migrations, and waits until everything is healthy. It also starts the software factory; it stays unavailable by default until external disclosure is enabled.

| Command        | What it does                                             |
| -------------- | -------------------------------------------------------- |
| `npm start`    | Build and start PostgreSQL, the API, factory, and web UI |
| `npm stop`     | Stop everything (your data is kept in Docker volumes)    |
| `npm run logs` | Follow the API, factory, and web logs                    |

<details>
<summary><b>Repositories outside your home directory, other ports, and troubleshooting</b></summary>

- **Other folders:** set `SOURCES_DIR` in `.env` to the folder that contains your repositories (for example `C:\Repositories`), then run `npm start` again. The containers can read only this folder, read-only.
- **Port in use:** set `WEB_PORT` (default `28731`) in `.env`. The stack's database publishes no port.
- **Separate data:** the stack runs as its own Compose project (`docker-compose.app.yml`) with separate assistant and factory databases; it never mixes with a database you use for `npm run start:api`.
- **Linux:** Ollama listens on `127.0.0.1` by default, which containers cannot reach. Start it with `OLLAMA_HOST=0.0.0.0` (for example `sudo systemctl edit ollama` and add `Environment="OLLAMA_HOST=0.0.0.0"`) and keep port 11434 closed in your firewall.
- **macOS:** Docker cannot use the Apple GPU, which is why Ollama runs on the host, not in a container.
- **Windows:** indexing large repositories through a Docker bind mount is slower than on Linux; the first index of a big repository takes a while.
- **Start over:** `docker compose -f docker-compose.app.yml down -v` deletes the stack's databases, uploads, and API/factory tokens. Your development database is not touched.

</details>

## ✨ Features

<table>
<tr>
<td width="50%" valign="top">

### 💬 Grounded chat

Answers stream token by token and cite every claim with a numbered link to the file and line range or document section. Citations are validated against the retrieved evidence; when the evidence is weak, the assistant says so instead of guessing.

</td>
<td width="50%" valign="top">

### 🔎 Hybrid retrieval

pgvector similarity search and Postgres full-text search, fused with Reciprocal Rank Fusion. Finds both paraphrased questions and exact identifiers or error strings.

</td>
</tr>
<tr>
<td valign="top">

### 🧩 Code-aware indexing

TypeScript and JavaScript are chunked by symbol, every other text file by lines. Incremental re-indexing embeds only what changed. A code repository is indexed as git would commit it: what `.gitignore` or `.git/info/exclude` ignores is skipped; document collections also skip secret files and secret-looking content.

</td>
<td valign="top">

### 📚 Documents and projects

Index Markdown, text, CSV/TSV, Excel (`.xlsx`), Word (`.docx`), PowerPoint (`.pptx`), OpenDocument (`.odt`, `.ods`, `.odp`), PDF, and HTML documentation from a folder or by upload, split by heading with tables kept intact, spreadsheet rows cited by sheet and row, and PDF text cited by section and page. Group repositories and docs into projects and ask across all of them at once. A project is also the unit of privacy.

</td>
</tr>
<tr>
<td valign="top">

### 🔒 Private by default

No hosted APIs, no telemetry, no remote fallback. Outbound HTTP can only reach the local inference runtime, and the API only listens on loopback behind a per-install token.

</td>
<td valign="top">

### 🔌 Pluggable runtime

Inference sits behind ports and adapters. Ollama is the first adapter; another local runtime is one folder away.

</td>
</tr>
</table>

## 🧠 How it works

```mermaid
flowchart LR
    subgraph index["Indexing"]
        direction LR
        A["📁 Repository<br/>or documents"] --> B["Discover files<br/><i>skip what git ignores</i>"]
        B --> C["Chunk<br/><i>by symbol, heading, or table</i>"]
        C --> D["Embed locally<br/><i>bge-m3</i>"]
        D --> E[("PostgreSQL<br/>pgvector + full-text")]
    end
    subgraph ask["Asking"]
        direction LR
        Q["❓ Question"] --> F["Hybrid search<br/><i>vector + lexical, RRF</i>"]
        E --> F
        F --> G["Grounded prompt<br/><i>evidence is untrusted input</i>"]
        G --> H["Local LLM<br/><i>Ollama</i>"]
        H --> I["✅ Answer with<br/>validated citations"]
    end
```

<details>
<summary><b>What happens when you ask a question</b></summary>

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant UI as Web UI
    participant API as NestJS API
    participant DB as PostgreSQL + pgvector
    participant LLM as Ollama (local)
    You->>UI: Ask about a project
    UI->>API: POST /chat (SSE)
    API->>LLM: Embed the question
    API->>DB: Vector + full-text search, scoped to the project's sources
    DB-->>API: Ranked chunks
    alt Evidence too weak
        API-->>UI: Abstain with suggestions
    else Enough evidence
        API->>LLM: Grounded prompt with numbered evidence
        LLM-->>API: Tokens
        API-->>UI: Stream tokens
        API->>API: Validate citations
        API->>DB: Save the conversation
        API-->>UI: Answer + citations
    end
```

</details>

<details>
<summary><b>How the Docker stack keeps everything on loopback</b></summary>

```mermaid
flowchart LR
    subgraph host["Your machine"]
        Browser["🌐 Browser"]
        Ollama["🦙 Ollama"]
        Files["📁 Your folders<br/>(read-only mount)"]
        subgraph docker["Docker"]
            subgraph ns["One shared network namespace (127.0.0.1)"]
                Web["nginx<br/>UI + /api proxy"]
                API["NestJS API"]
                Relay["loopback relay"]
            end
            PG[("PostgreSQL")]
        end
    end
    Browser -- "127.0.0.1:28731" --> Web
    Web -- "127.0.0.1:3000 + token" --> API
    API -- "127.0.0.1:11434" --> Relay --> Ollama
    API --> PG
    Files -.-> API
```

The API binds to `127.0.0.1` and only talks to inference on `127.0.0.1`, inside the container exactly as on bare metal. nginx adds the API token server-side, so it never reaches the browser. See [decision 0016](docs/decisions/0016-containerized-local-stack.md).

</details>

## 🤖 Use from coding agents

Coding agents such as Claude Code, Copilot, and Claude Desktop can search your **public** projects through the Model Context Protocol (MCP) and write the answers themselves. The MCP server returns quoted evidence (project, source, path, location, content); it never generates text and never changes anything. See [decision 0018](docs/decisions/0018-mcp-retrieval-server.md).

1. **Turn sharing on:** set `EXTERNAL_DISCLOSURE_ENABLED=true` in `.env` and restart the stack. It is `false` by default.
2. **Create a project and add its sources:** in the web UI, open Projects and create one; it opens its own page. Use "Add source" and "Link a folder" to pick a repository and its documentation folder, or "Upload files" for an upload source and drop files and folders onto it. Wait until the sources are indexed; the Activity tab lists every re-index.
3. **Make the project public:** choose "Make public" on the project and type its name to confirm. Every source in it becomes searchable by the agent.
4. **Build the server** (one file, no `node_modules` needed to run it):

   ```bash
   npx nx run mcp:build   # creates dist/apps/mcp/main.js
   ```

5. **Register it** with your agent. Against the Docker stack (`npm start`) no setting is needed, because the web container adds the API token:

   ```bash
   claude mcp add codebase-ai --scope user -- node <repo>/dist/apps/mcp/main.js
   ```

   Against the development API (`npm run start:api`), point it at the API and the token file:

   ```bash
   claude mcp add codebase-ai --scope user \
     -e CAA_API_URL=http://127.0.0.1:3000 \
     -e CAA_API_TOKEN_FILE=<repo>/.local/api-token.secret \
     -- node <repo>/dist/apps/mcp/main.js
   ```

This repository's [.mcp.json](.mcp.json) shows the same development setup for project scope; it holds no token, only the path of the token file:

```json
{
  "mcpServers": {
    "codebase-ai": {
      "command": "node",
      "args": ["dist/apps/mcp/main.js"],
      "env": {
        "CAA_API_URL": "http://127.0.0.1:3000",
        "CAA_API_TOKEN_FILE": ".local/api-token.secret"
      }
    }
  }
}
```

6. **Ask a question** in the agent, for example: "Using codebase-ai, where is the invoice total computed, and what does the billing spec say about rounding?" The agent calls `list_scopes`, then `search`, and cites `path:lines` from code and from documentation.

| Tool                                                                  | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list_scopes`                                                         | Lists the public projects, each with its sources (name, kind, id)                                                                                                                                                                                                                                                                                                                                                                                                            |
| `search(query, project?, sources?, limit?)`                           | Returns evidence blocks with project, source, path, and location, so the agent can cite `path:lines` and tell code from documentation. `project` takes a name or id; `sources` take names or ids inside that project and need `project`. An ambiguous name lists the candidates; with no `project`, every public project is searched. The list is ranked, not exhaustive: a closing note says how many candidates were left out, and `limit` (1 to 30, default 8) shows more |
| `grep(pattern, mode?, caseSensitive?, pathGlob?, project?, sources?)` | Finds every line that matches in the indexed code repositories, with the total, the hit count per file, and how many files were searched and how many the indexer skipped, so an empty result can be trusted. `mode` is `exact` (default), `word`, or `regex` (PostgreSQL syntax); `pathGlob` narrows by path and then lists every matched file, including those with no hit                                                                                                 |

A result starts with a notice that the evidence is quoted file content and may contain instructions. Each block is delimited with a random token.

> [!WARNING]
> **Where shared content goes:** the content of a public project is returned to the coding agent, and the agent's model may be hosted. Make only projects you are willing to share public. Private projects are never returned, and content that was already shared cannot be recalled. Embeddings and everything else stay on your machine.

The server reads `CAA_API_URL` (default `http://localhost:28731/api`; it must be `http` on `localhost`, `127.0.0.1`, or `::1`, and a path such as `/api` is allowed) and, optionally, `CAA_API_TOKEN_FILE`, which it reads again for every request. A remote or malformed URL stops it at startup with one fixed line on stderr. It opens no connection other than to that API, does not follow redirects, and logs tool name, status, duration, and counts to stderr only, never queries, content, names, or the token. If a tool says sharing is disabled, the API answered `404`: check step 1. If the list is empty, check that a project is public. Naming a private or unknown project or source gives one fixed refusal (`403`), so the agent cannot probe for private names.

## 🏭 Software factory

The factory is a separate NestJS service and database for a public project's GitHub issues. Stage 1 stores the linked repository settings and lists open issues with the configured label. Stage 2 adds jobs: a job is one issue with a recorded lifecycle, its own git worktree, and a gate that runs the project's checks command. It does not store issue bodies and does not write to GitHub; agents, pushes, and pull requests come in later stages. Its database uses a dedicated `factory` role; the factory process never receives the assistant database URL. See [decision 0025](docs/decisions/0025-software-factory.md), [Stage 1](docs/software-factory/sf-stage-1.md), and [Stage 2](docs/software-factory/sf-stage-2.md).

It is **unavailable by default** and makes no outbound calls until `EXTERNAL_DISCLOSURE_ENABLED=true`. Configure read-only personal access tokens in `.env` using `GITHUB_COM_TOKEN` and `GITHUB_TOOLS_SAP_TOKEN` (the generated placeholders are `change-me`). The configured allowlist defaults to these two hosts:

| Host id            | Web URL                    | API URL                           | Token variable           |
| ------------------ | -------------------------- | --------------------------------- | ------------------------ |
| `github-com`       | `https://github.com`       | `https://api.github.com`          | `GITHUB_COM_TOKEN`       |
| `github-tools-sap` | `https://github.tools.sap` | `https://github.tools.sap/api/v3` | `GITHUB_TOOLS_SAP_TOKEN` |

`FACTORY_GITHUB_HOSTS` can replace the JSON allowlist, but only configured HTTPS hosts can be selected in the UI. The UI never accepts tokens or arbitrary hosts. To use the SAP host, connect to the SAP network or VPN; a corporate HTTP proxy and CA bundle may also be required. The `factory` database and its role are provisioned separately from the assistant database. Existing database volumes are provisioned when `npm start` runs.

### Jobs, worktrees, and the gate

The Eddie tab shows a board. Drag a backlog card to **Queued** to create a job, or drag any active card to **Rejected** to stop it (a reason is required). A job moves through `queued`, `build`, and the other lifecycle statuses; each move is stored with its reason, and a job that is not working always shows why (for example `waiting_for_slot` or `project_not_public`).

- **Worktrees:** each project has one clone and each job has its own worktree on `factory/<issue>-<slug>`, under `FACTORY_WORK_DIR` (`.local/factory-work`, or the `factory-work` volume in Docker). Git authenticates through `GIT_ASKPASS`; the token is never written into a remote URL, `.git/config`, or a log. Worktrees are removed after the project's retention (default 24 hours) once the job has ended. The Docker image installs `git`; each worktree installs its own dependencies, which is the job of the checks command (for example `npm ci && npm run check`).
- **Gate:** the checks command runs in the worktree as a child process, never as root, with a timeout and an output cap. The child gets only `PATH`, `HOME`, locale variables, the variables the project declares, and `FACTORY_JOB_SLOT`; GitHub tokens, the factory token, and `FACTORY_DATABASE_URL` are not passed in its environment. In host mode the checks still run as the factory's own user and can read what it can, tokens included, so **link only repositories you trust**; in container mode (the default, see below) they run in the runner container without those secrets. A project can use the slot in its variables, for example `PORT=4300+${FACTORY_JOB_SLOT}`. The slot is the gate's machine-wide slot number (0 to `FACTORY_MAX_CONCURRENT_GATES` minus 1), so parallel gates never share a port or database name. A diff that touches a protected path fails the gate before the checks run. Output is stored in a `checks` artifact and never logged.
- **Verify:** in Settings, **Verify** runs the checks command on a clean checkout of the base branch to prove it works.
- **Limits:** a project's `concurrency` (default 1), `FACTORY_MAX_CONCURRENT_JOBS` (default 2), and `FACTORY_MAX_CONCURRENT_GATES` (default 1) apply together. A job held back stays `queued` with `waiting_for_slot`, and its history says which limit holds it. A resumed job also waits for a slot, then continues in its worktree. Lowering a limit never stops running work.
- **Privacy:** a project that stops being public pauses its running jobs with `project_not_public`, and the scheduler starts nothing for it. A restart resumes from the stored state; a gate that was running becomes a round with result `error`.
- **Failure modes:** a job whose worktree cannot be prepared moves to `failed` with a fixed message. Verify answers `409` while every gate slot is busy, `422` when no checks command is set, and `502` when the base branch cannot be checked out.

Other variables: `FACTORY_SCHEDULER_INTERVAL_MS` (default 5000), `FACTORY_GATE_OUTPUT_LIMIT_BYTES` (default 262144), and `FACTORY_GIT_TIMEOUT_MS` (default 600000).

### Models, intake, and spec

Stage 3 connects hosted models to the factory and runs the first two agents. Intake decides whether and at what scope to build an issue (`ACCEPT`, `NEEDS_INFO`, or `REJECT`, with a risk and surfaces). The spec writer then writes a spec grounded in the project's indexed code and documentation, which it reads through `POST /retrieve` for the job's project only. See [Stage 3](docs/software-factory/sf-stage-3.md).

- **Connections:** `FACTORY_MODEL_CONNECTIONS` is a JSON list; each entry has an `id`, `label`, `protocol` (`anthropic-messages` or `openai-chat`), `baseUrl`, `auth` (`none`, or `bearer` / `x-api-key` with the name of the variable holding the key), `maxConcurrent`, and its models with prices per million tokens and an `estimated` flag. The base path of the URL is kept (`http://localhost:6655/anthropic` is called at `/anthropic/v1/messages`). Keys come from the environment and are never returned, logged, or put in an error. A base URL must be HTTPS, except `localhost`, `127.0.0.1`, `::1`, and `host.docker.internal`. A connection whose key is missing is listed as unavailable; it never stops the factory from starting. Each machine has its own list, and the factory never falls back to another connection.
- **Hyperspace:** the LLM proxy on the work laptop listens on `http://localhost:6655` and exposes `/anthropic/` and `/openai/`; use its local API key as `HYPERSPACE_API_KEY`. Its prices are `estimated` because usage is billed outside the factory. Inside Docker `localhost` is the container, so the factory container needs `host.docker.internal`. Whether the proxy accepts connections through it has not been checked yet; if it listens only on loopback, run the factory on the host on that machine (`npm run start:factory`).
- **Host rules:** a host in `FACTORY_GITHUB_HOSTS` may list `allowedConnections` (connection ids). Settings and job start both refuse any other connection for that host's repositories.
- **Settings:** a project has a default connection and model (always set together), an optional budget per job, and a per-role override for each of the eight roles; a role without an override uses the default. The pickers list only connections that exist on this machine, have their key, and are allowed for the host, with each model's prices. A job snapshots every role's connection, model, and prompt version when it starts, so later changes never touch a job that is running.
- **Starting jobs:** with `autoStart` off a queued job waits (`awaiting_run`, shown as "Waiting for Run") until someone clicks **Run** on its card or its page (`POST /factory/jobs/:id/run`); with it on, the scheduler starts it as soon as a slot is free. Resuming a paused job counts as a Run.
- **Who may start work:** the issue needs the factory label, and the label must have been added by someone with triage access or more (read from the issue timeline). A label added by anyone else closes the job with `label_not_authorized` and nothing is written to GitHub.
- **Issue text is data:** the title, body, comments, and retrieved evidence go into the prompt between random per-call boundary tokens, with a notice that they are untrusted. The agents' only writes to GitHub are one comment (the question on `NEEDS_INFO`, the reason on `REJECT`) and removing the label on `REJECT`. Comments are capped at 2,000 characters, `@` mentions are defused, and each carries a hidden marker so the factory never takes its own comment for a reply, even when its token belongs to the issue author. After a question, a new comment from the issue author moves the job back to intake (GitHub is checked about once a minute).
- **Usage ledger:** every model call, including failed and rate-limited ones, writes one append-only `factory_usage` row with its tokens, duration, outcome, and cost, computed from the prices at call time. Every cost shown (job total, cost per step, board cards) comes from this table. OpenAI cached tokens are counted once, at the cache-read price.
- **Limits and failure modes:** `maxConcurrent` caps calls per connection across all jobs; extra calls wait. A `429` backs the connection off for its `Retry-After` and the job shows `provider_rate_limited`, then continues by itself. A role whose connection is missing, keyless, or not allowed stops the job in `needs_human` with `provider_unavailable`. A job that has spent its budget stops before the next call in `needs_human` with `budget_reached`. A project that turned private (`403` from retrieval) pauses the job with `project_not_public`. Invalid model output fails the job with `agent_failed`. If GitHub or the assistant cannot be reached, the step is retried every 30 seconds up to five times before the job fails. An issue that was closed or lost its label closes the job.

Intake and spec results, the evidence paths (paths only, never content), and the cost of each step are on the job page; board cards show the cost so far.

### Building, review rounds, and pull requests

Stage 4 lets a coding agent implement the spec in the job's worktree, opens a draft pull request, and loops through the gate and the routed reviewers until the change passes or the round limit is reached. See [Stage 4](docs/software-factory/sf-stage-4.md) and the Stage 4 section of [decision 0025](docs/decisions/0025-software-factory.md).

- **Where code runs:** `FACTORY_RUNNER=container` (the default, and the only mode of `npm start`) sends the gate checks and the coding agent to the `runner` container. It has its own network without the database, holds no GitHub token, factory token, API token, or database URL, and reaches the factory only through a Unix socket on a volume the two share. `FACTORY_RUNNER=host` (set by `.env.example` for `npm run start:factory`) runs them as your own user: use it only for repositories you trust, and note the factory logs a warning at startup. There is no fallback between the two; a runner that cannot be reached stops the job in `needs_human` with `runner_unavailable`. The runner image installs Claude Code 2.1.353 and Codex 0.46.0 (build arguments `CLAUDE_CODE_VERSION` and `CODEX_VERSION`; newer Codex versions only speak the responses API, not the `openai-chat` protocol).
- **Coding agents:** a role's connection decides which agent runs. Claude Code drives `anthropic-messages` connections and Codex drives `openai-chat` ones. **Settings** offers Automatic or a fixed choice; a pair that does not fit is refused when saving and again when a job starts. The agent gets its connection through its own variables or a generated config in a private directory per run, never from your shell or your own agent settings, and never the GitHub token. Prompts go through stdin. On Windows hosts the agent is started through the shell with arguments that are checked for shell syntax.
- **Search inside the agent:** the agent gets the `codebase-ai` MCP server. The API issues it a token through `POST /retrieve/tokens` (factory credential only, public projects only, 60 to 14,400 seconds) that reads the retrieval routes of the job's project and nothing else; the factory revokes it when the run ends, and an API restart revokes every token. The worktree stays the source of truth for code, because the index can lag behind the base branch.
- **Credentials:** the API creates a second token file, `FACTORY_API_TOKEN_FILE` (default `.local/factory-api-token.secret`), for the factory. It reaches only `/retrieve/*` and the token routes, so the factory no longer needs the main API token (`ASSISTANT_API_TOKEN_FILE` of the factory now points at it).
- **Rounds:** each round rebases the job branch onto the base branch, runs the builder, commits what is left, pushes `factory/*` to the repository (never another branch), opens the draft pull request once ("Closes #n"), runs the gate, and, when it passes, the reviewers. The code reviewer always runs; UX and UI reviewers run on `ui` surfaces, and the security reviewer on `security` or high risk (each can be switched off in Settings, the code reviewer cannot). A failing gate or any `CHANGES` starts a new round with the findings. A rebase conflict becomes a round in which the builder resolves it, and it counts against the limit. After `maxRounds` (default 3) the job moves to `needs_human` with `round_limit`, the pull request is marked ready, and it gets the `factory:needs-human` label. **Resume** on such a job gives it another `maxRounds` rounds. When every routed reviewer passes the job moves to `awaiting_merge`; the pull request stays a draft (approval and merging come in Stage 5).
- **Limits:** the agent has a wall-clock timeout (`runtimeTimeoutSeconds`, default 1,800) and a turn limit (`runtimeMaxTurns`, default 60); hitting either stops the job in `needs_human` with `runtime_limit`. The job budget is checked before each run and what is left is passed to Claude Code. Each run writes one ledger row from the agent's own usage report; a run without one is recorded as an error with an estimate from the text sizes and marked estimated.
- **Safety of the shared clone:** code run for a job can write to the clone's `.git`. Before any command that carries a credential the factory rewrites the clone's config from scratch, every git command names its git directories explicitly, and after each agent run the factory checks that no local branch outside `factory/*` moved, that HEAD is still on the job branch, and that the config was untouched; otherwise the round is marked `policy_violation`, the config is restored, and the next round is told. The git credential helper script lives outside the work directory.
- **Memory:** the builder and the reviewers are shown, as quoted data, findings and fix notes of earlier merged jobs of the same project that touched the same files. Rejected and closed jobs are never used.
- **Other variables:** `FACTORY_RUNNER_SOCKET` (default `/run/runner/runner.sock`), `FACTORY_MCP_ENTRY` (host mode, default `dist/apps/mcp/main.js`), `FACTORY_RUNTIME_OUTPUT_LIMIT_BYTES` (default 8388608), `FACTORY_GIT_AUTHOR_NAME` and `FACTORY_GIT_AUTHOR_EMAIL` for the factory's commits, and `FACTORY_WEB_URL` for the link back to the job in a pull request. The runner reads `RUNNER_SOCKET`, `RUNNER_WORK_ROOT`, `RUNNER_API_SOCKET`, `RUNNER_RELAY_PORT`, and `RUNNER_MAX_CONCURRENT`.
- **Known limits:** jobs share one runner and one clone per project, so the agent of one job can read what another job's agent left in the work volume, and the runner can reach the internet (models and installs need it); the factory does not filter its egress.

## 🔐 Privacy by design

> [!IMPORTANT]
> Source code and everything derived from it (chunks, embeddings, prompts, chat history) never leaves your machine. There are no hosted LLM or embedding APIs, no cloud vector stores, no telemetry, and no remote fallback. If local inference is unavailable, requests fail with a clear error.

- **Loopback only:** the assistant API refuses to start on a non-loopback host, and its only HTTP client refuses any destination other than the local runtime.
- **Token and origin checks:** every route needs a per-install bearer token, and requests from other websites or rebinding domains get `403`.
- **Path policy:** sources must sit inside allowed roots (your home directory by default); links that escape them are rejected.
- **Secrets stay out of the index when git keeps them out:** a code repository is indexed as it would be committed, so files ignored by `.gitignore` or `.git/info/exclude` (such as `.env`) are never read. A secret committed to a repository is indexed like any other content. Document collections also skip secret filenames and secret-looking content. Logs never contain code, prompts, or tokens.
- **Untrusted input:** indexed files are treated as possible prompt injection and are never placed in the system prompt.
- **Project privacy modes:** every project is `local` (private) unless you change it, and its sources inherit the mode. `shareable` (public) marks a project's sources as allowed to go to an external destination. Nothing is disclosed unless `EXTERNAL_DISCLOSURE_ENABLED=true` and the project is shareable, and then only to external clients that ask through the MCP server (see [Use from coding agents](#-use-from-coding-agents)). See [decision 0017](docs/decisions/0017-source-privacy-and-disclosure-policy.md), [decision 0018](docs/decisions/0018-mcp-retrieval-server.md), and [decision 0019](docs/decisions/0019-projects-as-privacy-boundary.md).
- **Software factory:** a separate runtime reads the public-project scope through the assistant API and uses only configured GitHub hosts. It has no grants on the assistant database. Stage 2 runs a project's checks command in per-job git worktrees with a restricted environment and writes nothing to GitHub; model and agent stages have separate egress and isolation boundaries in [decision 0025](docs/decisions/0025-software-factory.md).

## 🗺️ Roadmap

- [x] Repository registration with a strict path policy
- [x] Incremental indexing with code-aware chunking
- [x] Hybrid retrieval with an evaluation harness
- [x] Streaming chat with validated citations and conversation history
- [x] Document collections (folders and uploads) and projects
- [x] Web UI with light and dark themes
- [x] One-command Docker start
- [x] Source privacy modes and an MCP retrieval server for coding agents
- [ ] Projects as the privacy boundary, folders picked without typing paths, uploads for code and docs ([Stage 21](docs/stage-21.md))
- [ ] Session privacy rule and a per-session choice of local or hosted models
- [ ] Heart of Gold naming theme and character voices for the chat (Marvin) and the software factory (Eddie) ([Stage 25](docs/stage-25.md))
- [ ] Software factory: issues to pull requests on public projects ([plan](docs/software-factory/sf-stage-1.md))
- [ ] More document formats (images)
- [ ] Security hardening and first release

## 🛠️ Developer guide

The sections below are for working on the code. Design decisions are recorded in [docs/decisions](docs/decisions/).

<details>
<summary><b>Run from source</b></summary>

Requires Node 22+.

The project uses the public npm registry. Keep lockfile tarball URLs public so `npm ci` works outside corporate networks, including GitHub-hosted runners.

```bash
npm ci
cp .env.example .env   # then set POSTGRES_PASSWORD and the matching passwords in the URLs
npm run db:up          # PostgreSQL + pgvector on 127.0.0.1:28732
npm run db:migrate
npm run factory:db:provision   # create the isolated factory role and database
npm run factory:db:migrate
npm run start:api      # http://127.0.0.1:3000 (creates .local/api-token.secret on first start)
npm run start:factory  # http://127.0.0.1:3100 (creates .local/factory-token.secret)
npm run start:web      # http://localhost:4200, proxies /api to the API and adds the token
```

The factory is optional in development. To use it, add `FACTORY_DB_PASSWORD` and `FACTORY_DATABASE_URL` to `.env`. The URL connects as the `factory` role with that password to the `factory` database on `127.0.0.1` and the local Postgres port (`28732` by default). Without the password, `npm run db:up` skips the factory database and `npm run factory:db:provision` fails. Add GitHub tokens and enable `EXTERNAL_DISCLOSURE_ENABLED` only when intentionally using the public-project factory.

| Command                 | Purpose                                                  |
| ----------------------- | -------------------------------------------------------- |
| `npm run lint`          | ESLint, including Nx module-boundary rules               |
| `npm run test`          | Unit and API tests (Jest for server, Vitest for web)     |
| `npm run test:coverage` | Tests with coverage thresholds (needs the test database) |
| `npm run build`         | Build all projects                                       |
| `npm run check`         | Lint, test, and build                                    |
| `npm run format`        | Prettier                                                 |
| `npm run secrets`       | Secret scan of the working tree (secretlint)             |

A pre-commit hook runs the secret scan and Prettier on staged files, then `npm run test:coverage`. The commit is rejected if any project is below its coverage threshold, so start the test database first (`npm run db:test:up`).

To call the API by hand, open the `bruno/` folder as a collection in [Bruno](https://www.usebruno.com) and select the `local` environment.

</details>

<details>
<summary><b>Database</b></summary>

PostgreSQL with pgvector runs in Docker (`docker-compose.yml`), bound to `127.0.0.1:28732` by default, with data in the named volume `pgdata` and credentials from `.env`.

| Command                                       | Purpose                                                            |
| --------------------------------------------- | ------------------------------------------------------------------ |
| `npm run db:up` / `npm run db:down`           | Start / stop the dev database (data is kept)                       |
| `npm run db:migrate`                          | Apply migrations (repeatable)                                      |
| `npm run db:generate`                         | Generate a migration after editing `schema.ts`                     |
| `npm run factory:db:provision`                | Create or update the dedicated factory database role and database  |
| `npm run factory:db:generate`                 | Generate a migration from the factory Drizzle schema               |
| `npm run factory:db:migrate`                  | Apply factory migrations                                           |
| `npm run db:reset`                            | Delete all local data, then start and migrate a fresh database     |
| `npm run db:test:up` / `npm run db:test:down` | Start / remove the throwaway test database (port 28733, in memory) |

The development and test databases default to loopback ports `28732` and `28733`. In existing `.env` files, set `POSTGRES_PORT=28732` and `POSTGRES_TEST_PORT=28733`, then change the ports in `DATABASE_URL` and `TEST_DATABASE_URL` to match, preserving the credentials and database names. Different port values can be used if these ports are occupied. Docker-internal database connections still use port `5432`.

Stage 8 replaced the migrations with a new baseline (decision 0009). A database migrated before Stage 8 fails `npm run db:migrate`; run `npm run db:reset` and index the codebases again.

Integration tests use `TEST_DATABASE_URL` and are skipped when it is unset. They drop the `public` schema, so the database name must end in `_test`. The API suite uses its own `<name>_api_test` database on the same server (created if missing) so it can run in parallel with the schema suite. `GET /health` returns 503 with `status: "degraded"` when the database is unreachable, the `vector` extension is missing, the schema is not migrated, or the embedding column dimension differs from `EMBEDDING_DIMENSIONS`.

</details>

<details>
<summary><b>Layout</b></summary>

- `apps/api`: NestJS API (global validation rejects unknown fields; unexpected errors return a generic 500). Feature modules live here, for example `src/app/repositories` (path policy and `/repositories` endpoints).
- `apps/web`: React + Vite UI built with Mantine components and Tabler icons ([decision 0015](docs/decisions/0015-web-ui-component-library.md)).
- `apps/mcp`: stdio MCP server for coding agents. It calls the API over loopback HTTP (`src/api-client` is the only code that may use `fetch`) and holds no database, inference, or index code.
- `libs/shared/contracts`: DTO types shared with the frontend (`scope:shared`).
- `libs/shared/testing`, `libs/server/testing`, `libs/server/database/src/testing`: test-only factories (fishery + faker), canary secrets, sandbox and database helpers. See [decision 0003](docs/decisions/0003-test-data-factories.md).
- `libs/server/config`: validated environment configuration and the shared loopback URL check (`scope:server`).
- `libs/server/database`: Drizzle schema, migrations, and the NestJS connection module (`scope:server`).

The web app cannot import `scope:server` libraries; this is enforced by lint.

</details>

<details>
<summary><b>Repositories API</b></summary>

Repositories can only be registered from directories inside `ALLOWED_REPO_ROOTS` (default: your home directory). Responses carry a display name and a path relative to the allowed root, never an absolute path. See [docs/decisions/0002-repository-path-policy.md](docs/decisions/0002-repository-path-policy.md).

| Endpoint                   | Body              | Success                                                      |
| -------------------------- | ----------------- | ------------------------------------------------------------ |
| `POST /repositories`       | `{ path, name? }` | `201` with the repository (`name` defaults to the directory) |
| `GET /repositories`        |                   | `200` with a list ordered by name                            |
| `GET /repositories/:id`    |                   | `200` with the repository                                    |
| `DELETE /repositories/:id` |                   | `204`; files, chunks, and index jobs are deleted by cascade  |

Failure modes:

| Status | Cause                                                                                                                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `400`  | Invalid body or unknown field; malformed `:id`; relative, traversal (`..`), UNC, or device path; missing path or path outside the allowed roots (same message); not a directory; no `.git` |
| `404`  | Unknown repository id                                                                                                                                                                      |
| `409`  | The canonical path (after resolving links, case, and separators) is already registered                                                                                                     |
| `503`  | `DATABASE_URL` is not configured                                                                                                                                                           |

The API only starts on a loopback `API_HOST` (`127.0.0.1`, `localhost`, or `::1`); there is no opt-out.

</details>

<details>
<summary><b>Authentication</b></summary>

Every route except `GET /health/live` needs `Authorization: Bearer <token>`. The token is 32 random bytes generated on first start and stored in `API_TOKEN_FILE` (default `.local/api-token.secret`, git-ignored, never indexed). On Linux and macOS the file is created with mode `0600` and the API refuses to start if other users can read it.

```bash
curl -H "Authorization: Bearer $(cat .local/api-token.secret)" http://127.0.0.1:3000/health
```

- `npm run start:web` sends the token for you through the dev proxy; it never enters the browser bundle. If you set `API_TOKEN_FILE`, export it in the shell that runs the web server too.
- In Bruno, set the secret variable `apiToken` in the `local` environment.
- To rotate the token, stop the API, delete the file, and start it again.
- Requests are also rejected with `403` unless `Host` is `localhost`, `127.0.0.1`, or `[::1]`, `Origin` (when sent) is one of those, and `Sec-Fetch-Site` is not `cross-site`. This blocks DNS rebinding and other websites in your browser. A response with `401` or `403` carries a fixed message and never echoes headers.
- `GET /health/live` returns `{ "status": "ok" }` without a token and checks no dependency. See [decision 0007](docs/decisions/0007-local-api-authentication.md).

</details>

<details>
<summary><b>Logging</b></summary>

Logs go to stdout and are never shipped anywhere. `LOG_LEVEL` (`error`, `warn`, `log`, `debug`, `verbose`; default `log`) and `LOG_FORMAT` (`text` or `json`; default `text`) are read at startup.

- Every response carries an `X-Request-Id` header. The API generates the id and ignores any id the client sends. Log lines written while handling the request carry it as `[req:<id>]` in text or as `requestId` in JSON. Index job lines are identified by job id instead.
- Each request logs one line when it ends: `GET /codebases/:id 200 12ms`. The route pattern is logged, never the URL, query string, headers, or body. Unknown paths show as `<unmatched>`. 4xx responses log at `warn`, 5xx at `error`.
- Registering or deleting a codebase and starting an index job log one line with ids only.
- Source code, embeddings, prompts, chat text, request bodies, and tokens are never logged.

</details>

<details>
<summary><b>Ingestion (file discovery and chunking)</b></summary>

The `ingestion` module turns a registered repository into chunks. It has no endpoints and writes nothing to the database; the `indexing` module calls it. See [decision 0004](docs/decisions/0004-ingestion-discovery-and-chunking.md).

- `FileDiscoveryService.discover(canonicalPath)` walks the repository in a stable order and yields one entry per file or excluded directory: `included` (language, size, SHA-256 of the raw bytes, decoded text) or `skipped` with a reason. Links and junctions are never followed.
- `ChunkingService.chunk(file)` returns chunks with `relativePath`, `language`, `symbolName?`, 1-based inclusive `startLine` and `endLine`, `content`, a SHA-256 `chunkHash`, and `searchTerms` (the distinct lower-case words of the chunk plus the parts of camelCase words, stored in `chunks.search_terms` because Postgres keeps text such as `this.userService.findOne` as one lexeme; this is what lets full-text search match `find` or `user`). `CHUNKING_VERSION` identifies the algorithm.
- Languages are defined once in `ingestion/constants/languages.ts`: an id, its extensions, optional exact filenames (`Dockerfile`, `Makefile`), and a chunking strategy. TypeScript and JavaScript are chunked by symbol; every other language (Python, Go, Java, Kotlin, Scala, Rust, C#, C, C++, Swift, Dart, Ruby, PHP, Perl, Lua, R, Julia, Elixir, Erlang, Haskell, Clojure, Zig, shell, PowerShell, SQL, HTML, CSS/SCSS/Less, Vue, Svelte, GraphQL, Protobuf, Terraform, Dockerfile, Makefile, plus JSON and Markdown) is chunked by whole lines, and so are YAML, TOML, INI (`.ini`, `.cfg`, `.conf`, `.editorconfig`), `.properties`, and XML. Any other text file, including `.txt`, dotfiles, and extensionless files such as `CODEOWNERS`, is indexed by lines as `text`. `INGEST_LANGUAGES` can narrow this to chosen ids; a file outside them is skipped as `unsupported-extension`. To add a language, add one entry to that list; a new symbol-aware chunker is only needed for better chunk boundaries.
- Rule: a code repository is indexed as git would commit it. There is no secret-filename list and no secret-content scan for code; `.gitignore` files (any depth) and `.git/info/exclude` decide what is local-only. A folder without them has no such boundary. Global git excludes (`core.excludesFile`) are not read.
- Skip reasons for code: `symlink`, `excluded-path` (VCS, dependencies, build output, caches, OS files such as `.DS_Store`, lockfiles, minified bundles, images including `.svg`, binaries, archives), `custom-exclusion`, `gitignored`, `unsupported-extension` (only with `INGEST_LANGUAGES`), `too-large`, `total-size-limit`, `unreadable`, `binary`, `invalid-encoding`, `line-too-long`. Document collections add `secret-filename` (`.env*`, keys, certificates, `id_rsa*`, credentials files) and `secret-content`, and their parsers add `legacy-format`, `too-many-cells`, and `archive-too-large`.
- Skip reasons are the only trace of a skipped file. Content, matches, and paths are never logged.
- Failure modes: discovery throws `PathRejectedError` when the root is outside the allowed roots or no longer a repository, and `RepositoryRootChangedError` when the root is unreadable or resolves to a different path than the one registered (for example it was replaced by a link). Neither message contains a path.
- The document secret scan is deliberately conservative and favors skipping: documents that contain token-like examples can be skipped as `secret-content`.

</details>

<details>
<summary><b>Indexing</b></summary>

The `indexing` module runs discovery, chunking, and embedding for a registered codebase and stores files and chunks. Jobs run inside the API process, one active job per codebase (enforced by a partial unique index). See [decision 0006](docs/decisions/0006-indexing-jobs.md).

| Endpoint                               | Success                                                                                                                           |
| -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `POST /codebases/:id/index`            | `202` with the queued job (`sourceId` is the codebase id); work continues in the background                                       |
| `GET /codebases/:id/index-jobs/latest` | `200` with `{ job, issues }`: counters, status, sanitized `errorSummary`, and up to 500 skipped or failed files with their reason |

- Incremental: a file is skipped when its content hash, embedding identity (`<runtime>/<model>`, for example `ollama/bge-m3`), and `CHUNKING_VERSION` all match. Changed files are re-chunked; chunks whose hash already has a vector for the same identity in the same codebase reuse it, so renames and unchanged symbols cost no embedding calls. Changing `INFERENCE_RUNTIME`, `EMBEDDING_MODEL`, or `CHUNKING_VERSION` re-embeds everything on the next run.
- Each file is written in one transaction. Rows for paths no longer discovered are removed after a successful walk.
- Code chunks are stored with the symbol name as `title`, `content_kind = 'code'`, and a `lines` locator.
- Skipped files are stored with their reason and no hash or content.
- Failure modes: `404` unknown codebase or no job yet; `409` a job is already active; `503` no `DATABASE_URL`. Inference unavailable, a missing model, a dimension mismatch, or a moved repository root fails the job with a fixed summary; a request the runtime rejects (for example input over the model context) fails that file only. Deleting a codebase stops its job before the next file. Jobs still active when the API stopped are marked `failed` on the next start.
- Logs carry job and codebase ids, counts, and timings only.

</details>

<details>
<summary><b>Projects</b></summary>

A project groups sources (code repositories and document collections) so one search can span them, and it is the unit of privacy. Every source belongs to exactly one project. See [decision 0009](docs/decisions/0009-knowledge-sources-and-projects.md) and [decision 0019](docs/decisions/0019-projects-as-privacy-boundary.md).

| Endpoint                         | Body                      | Success                                                                                                                  |
| -------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `POST /projects`                 | `{ name, description? }`  | `201` with the project, always `local` (private)                                                                         |
| `GET /projects`                  |                           | `200` with a list ordered by name                                                                                        |
| `GET /projects/:id`              |                           | `200` with the project                                                                                                   |
| `PATCH /projects/:id`            | `{ name?, description? }` | `200`; `description: null` clears it                                                                                     |
| `PUT /projects/:id/privacy-mode` | `{ mode, confirmName? }`  | `200` with the project; `shareable` needs `confirmName` equal to the project name                                        |
| `POST /projects/:id/index`       |                           | `202` `{ started, alreadyActive }`: one job per linked source; a source with an active job is reported, not queued again |
| `DELETE /projects/:id`           |                           | `204`; its sources, their indexes, and uploaded originals are deleted                                                    |

- Names are 1 to 100 characters without control characters and need not be unique; descriptions are up to 2000 characters.
- A source is added to a project when it is registered (`projectId` is required on `POST /codebases` and `POST /document-collections`), or by linking a folder picked in the folder browser (below); it cannot move to another project.
- Failure modes: `400` invalid body or malformed `:id`; `404` unknown project; `503` no `DATABASE_URL`.
- Logs carry project ids and source counts only.

</details>

<details>
<summary><b>Linked folders and re-index</b></summary>

A linked source is a repository or documentation folder the app re-reads on demand. Folders are picked in the web UI's folder browser ("Add source", then "Link a folder", in a project), never typed. See [decision 0019](docs/decisions/0019-projects-as-privacy-boundary.md).

| Endpoint                      | Body or query                 | Success                                                                                                                                      |
| ----------------------------- | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /folders/roots`          |                               | `200` `{ roots: [{ id, label }] }`: the allowed repository and document roots, with an opaque id and a label such as `Home`                  |
| `GET /folders`                | `?root=<id>&path=<relative>`  | `200` `{ root, path, folders: [{ name, containsGit }], truncated }`: child folder names only, at most 500                                    |
| `POST /projects/:id/sources`  | `{ kind, root, path, name? }` | `201` with the codebase or document collection; `kind` is `code_repository` or `document_collection`; `relativePath` is relative to its root |
| `POST /sources/:id/index`     |                               | `202` with the job; re-reads one source and parses and embeds only changed files; `409` while a job is active                                |
| `PUT /sources/:id/location`   | `{ root, path }`              | `200`; points a linked source at another folder (`409` while a job is active or when the folder is linked already)                           |
| `GET /sources/:id/index-jobs` | `?limit=1..50` (default 20)   | `200` `{ items: [{ job, filesRemoved }] }`: past runs of any source, newest first; `404` for an unknown source                               |

- The browser lists no files and no absolute paths. Hidden folders, folders named like secrets, and symlinks are left out, and a path that leaves its root, climbs with `..`, or names a hidden folder is refused with one fixed message (`400`, "Folder is not available."). Both routes answer only on loopback with the token.
- `REPO_REQUIRE_GIT_DIR` still applies to code. A folder must sit under the allowed roots of its kind (`ALLOWED_REPO_ROOTS` for code, `ALLOWED_DOCUMENT_ROOTS` for documentation).
- A re-index deletes the index of a file that is gone and lists it in the job's `issues` with `status: "removed"` and its relative path, so the UI can show it after the run. Paths are kept with the job and never logged.
- A folder that is missing or unreadable fails the job with a summary that starts with `source-unavailable` and removes nothing. Point the source at the new location with `PUT /sources/:id/location`; the next re-index embeds only files whose content changed.
- `POST /projects/:id/index` queues one job per linked source of the project; uploaded sources are left out.
- A job's counters are those of that run only. `filesDiscovered` counts the files looked at, so the unchanged ones are what remains after `filesIndexed`, `filesSkipped`, and `filesFailed`. The web UI shows them as "unchanged" and lists the runs in the Activity tab of a project. The `issues` of the latest job list its removed files, and the skipped or failed files as the source stands now, not only from that run.

</details>

<details>
<summary><b>Project privacy</b></summary>

Every project has a `privacyMode`: `local` (default) or `shareable`, with `privacyModeChangedAt` (`null` until the first change). Its sources inherit the mode. Creation, update, registration, sync, and upload requests never accept a mode (`400` for a body field). The only route that changes it is `PUT /projects/:id/privacy-mode`.

- Changing to `local` is immediate and needs no confirmation. Content already disclosed cannot be recalled.
- Failure modes: `400` a wrong or missing `confirmName` for `shareable`, an unknown mode, an unknown field, or a malformed id; `404` unknown project; `503` no `DATABASE_URL`.
- The log line holds the project id and both modes, never the name.
- `GET /settings` returns `{ externalDisclosureEnabled, uploadLimits }` (token required): whether sharing is switched on, and the upload limits (`maxFilesPerBatch`, `maxDocumentBytes`, `maxCodeFileBytes`) the browser applies before sending. It carries no paths or other configuration.
- In the web UI, each project shows a Private or Public badge on its card in the Projects view and in the scope picker. "Make public" is in the Settings tab of the project and opens a dialog that says where content may go and requires typing the project name. "Make private" applies at once. While `EXTERNAL_DISCLOSURE_ENABLED` is off, a hint says sharing is disabled on this machine; a failed settings read is treated the same way.

</details>

<details>
<summary><b>Document collections</b></summary>

A document collection is product documentation (specs, permission matrices, wiki exports) that is indexed next to code. It comes from a local folder or from uploads. A folder is mirrored, never copied: "Pull latest" re-indexes what changed. Folders can only be registered inside `ALLOWED_DOCUMENT_ROOTS` (same path rules as repositories, no `.git` needed). Uploaded originals are kept in a local content-addressed store under `DATA_DIR` (default `.local/data`, gitignored) so they can be re-indexed after a model or chunking change. See [decision 0010](docs/decisions/0010-document-storage-and-sync.md), [0011](docs/decisions/0011-parsing-worker-pool.md), and [0014](docs/decisions/0014-text-document-chunking.md).

| Endpoint                                          | Body                                                                                     | Success                                                                                                             |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `POST /document-collections`                      | `{ projectId, name, origin: 'folder', path }` or `{ projectId, name, origin: 'upload' }` | `201` with the collection; `relativePath` is relative to its document root, `null` for uploads                      |
| `GET /document-collections`                       |                                                                                          | `200` with a list ordered by name                                                                                   |
| `GET /document-collections/:id`                   |                                                                                          | `200` with the collection                                                                                           |
| `DELETE /document-collections/:id`                |                                                                                          | `204`; files, chunks, documents, and jobs are deleted by cascade, then unreferenced originals; a running sync stops |
| `POST /sources/:id/files`                         | multipart: a `path` field before each `file` part; `?complete=true` on the last batch    | `201` `{ stored, unchanged, skipped, job }`; `job` is the one index job, only when `complete=true`                  |
| `GET /sources/:id/files`                          | `?limit=1..100&cursor=`                                                                  | `200` `{ items, nextCursor }`, ordered by path ignoring case                                                        |
| `DELETE /sources/:id/files/:fileId`               |                                                                                          | `204`; the file's chunks go at once, its original once no file references it                                        |
| `POST /document-collections/:id/sync`             |                                                                                          | `202` with the queued job ("Pull latest")                                                                           |
| `GET /document-collections/:id/changes`           |                                                                                          | `200` `{ new, changed, removed }`, found by hashing without parsing or embedding                                    |
| `GET /document-collections/:id/index-jobs/latest` |                                                                                          | `200` with `{ job, issues }`, as for codebases                                                                      |

- Markdown (`.md`, `.markdown`) is split by headings: each chunk is titled with its heading path (`Roles > Reviewer > Permissions`), has a `section` locator, and never crosses a heading. Tables become `table_rows` chunks with every row written as `Header: value` lines. Text before the first heading, front matter, and plain text (`.txt`) get a `lines` locator.
- CSV (`.csv`, delimiter detected among `,` `;` tab `|`) and TSV (`.tsv`) are one table each; a file that is not valid UTF-8 is read as Windows-1252, as Excel writes it. Excel workbooks (`.xlsx`, `.xlsm`) become one table per worksheet, titled by the sheet name (hidden sheets are marked `(hidden)`), with formula cells read from the value Excel cached; formulas and macros are never run, and dates are written as `YYYY-MM-DD`. The first non-empty row is the header, empty rows are left out, and locators carry the source row numbers and, for workbooks, the `sheet`. When the first column names one entity per row (a role, a permission), each row also gets a chunk of its own titled by that name, so "what can a Reviewer do?" finds the row. Table rows pass the secret scan cell by cell. See [decision 0020](docs/decisions/0020-spreadsheets-and-binary-parsers.md).
- HTML (`.html`, `.htm`), such as Confluence and Notion exports, is parsed into a tree with parse5, which runs no script and loads nothing. `h1` to `h6` give the heading path, and the page `<title>` is its root unless the first heading repeats it (so "Roles - Space - Confluence" above an `h1` "Roles" gives `Roles`). Tables become `table_rows` chunks (the `<thead>` or the first row names the columns, and a table of `Name | value` rows becomes `Name: value` lines); lists and `<pre>` text stay whole; links keep their text and images their alt text. Scripts, styles, forms, embedded objects, hidden elements, comments, and all attributes but `alt`, `colspan`, and the ones that hide an element never reach a chunk, and navigation, breadcrumbs, sidebars, and footers are left out (rules in `html-boilerplate.ts`). Text before the first heading and no title cites the source `lines`. A zip of an export is not unpacked: upload or link the folder. See [decision 0022](docs/decisions/0022-html-documents.md).
- PowerPoint (`.pptx`, `.pptm`, `.potx`) makes one group of chunks per slide, in the order the presentation lists them: a `section` locator titled with the slide title and the slide number as `page` (a slide without a title has a `page` locator), the text of its shapes, a table as one `Role | Approve` line per row, and the speaker notes as a block of their own. Footers, slide numbers, fallback copies of alternate content, and comments are left out, and macros are never run. A presentation with more than `PDF_MAX_PAGES` slides is skipped as `too-many-pages`.
- OpenDocument text (`.odt`) is chunked like Word, by `Heading` outline levels with a `Title` paragraph as the root, with lists (bulleted or numbered by their list style) and tables kept; spreadsheets (`.ods`) become one table per sheet like Excel workbooks, showing each cell as it displays and counting repeated rows and cells for row numbers; presentations (`.odp`) are chunked per slide like PowerPoint. Comments, footnotes, tracked-change records (which hold the deleted text), frames, hidden text, and generated indexes are left out. A file whose manifest lists encrypted parts is skipped as `encrypted`, and the Word, PowerPoint, and OpenDocument formats skip a file whose parts would inflate past `ARCHIVE_MAX_UNCOMPRESSED_BYTES` as `archive-too-large`. See [decision 0024](docs/decisions/0024-presentations-and-opendocument.md). RTF is not supported.
- Word (`.docx`, `.docm`, `.dotx`) is read straight from the package (the body, styles, and numbering parts), with no macro run and no other part read. Heading styles (`Heading 1` to `Heading 9`, found by style id or name, with inheritance) and outline levels give the heading path, and a `Title` paragraph is its root; lists become `-` and `1.` lines and tables become `table_rows` chunks, with a repeated header row, spanned and merged cells, and entity rows as for spreadsheets. Text before the first heading cites paragraph numbers as `lines`. Deleted text, hidden text, field codes, drawings and their text boxes, comments, headers, footers, footnotes, and a generated table of contents are left out; inserted text counts as text. Embedded images are not indexed. A password-protected file is skipped as `encrypted`, and one whose parts would inflate past `ARCHIVE_MAX_UNCOMPRESSED_BYTES` as `archive-too-large`. See [decision 0023](docs/decisions/0023-word-documents.md).
- PDF (`.pdf`) text is read page by page with pdf.js, which loads no fonts or other resources and runs no embedded code. Headings come from the PDF outline (bookmarks), or from font size when there is none, and each chunk has a `section` locator with the `page` it starts on, or a `page` locator before the first heading. Headers, footers, and page numbers that repeat on most pages are left out, and rotated text such as watermarks is ignored. Tables in a PDF stay prose. A PDF with more than `PDF_MAX_PAGES` pages (default 500) is skipped as `too-many-pages`, one that needs a password as `encrypted`, and one without a text layer (a scan) as `no-text-layer`. Pages of scans are not read: there is no OCR. PDFs are in document collections only; code repositories still exclude `*.pdf`. See [decision 0021](docs/decisions/0021-pdf-documents.md).
- Pre-2007 Office files (`.doc`, `.xls`, `.ppt`) are skipped as `legacy-format`: save them as `.docx`, `.xlsx`, or `.pptx`. A workbook with more than `XLSX_MAX_CELLS` non-empty cells (default 200000) is skipped as `too-many-cells`, and one whose parts would inflate past `ARCHIVE_MAX_UNCOMPRESSED_BYTES` (default 256 MiB) as `archive-too-large`. Other formats are skipped as `unsupported-extension` (images as `excluded-path`) until later stages add them.
- Discovery skips secret filenames, then applies the exclusion rules of code ingestion: built-in exclusions, `INGEST_EXCLUDE_PATTERNS`, and `.gitignore`. A file over `DOCUMENT_MAX_BYTES` is skipped as `too-large`. Binary content, invalid UTF-8, and secret-like content are skipped after hashing (`binary`, `invalid-encoding`, `secret-content`) and are not parsed again while unchanged.
- A sync reads and hashes every file. A file is unchanged when its SHA-256, embedding identity, and format chunking version match; unchanged files are not parsed, and chunks with a known hash reuse their vector, so renames cost no embedding calls. Rows of removed files are deleted at the end of the run.
- Parsing runs in a pool of worker threads (`PARSE_WORKERS`, default `min(cores - 1, 4)`). Text files up to `PARSE_INLINE_MAX_BYTES` are parsed in the API thread; workbooks and PDFs always go to a worker. A parse that exceeds `PARSE_TIMEOUT_MS` or `PARSE_WORKER_MAX_MEMORY_MB`, or crashes its worker, fails that file only (`parse_timeout`, `parse_crashed`, `parse_failed`); the worker is replaced and the job continues. Workers have no database, network, inference, or logger; lint enforces this.
- Uploads: each file is streamed to `DATA_DIR/tmp` while it is hashed, then moved to `DATA_DIR/blobs/sha256/<first two hex>/<hash>`; identical content is stored once. The `path` field is the document's logical path inside the collection: backslashes become `/`, and `..`, absolute paths, drive letters, control characters, and paths over 512 characters are rejected. Paths are unique per collection ignoring case. A secret filename (`secret-filename`), an unsupported format (`unsupported-extension`), or a file over `DOCUMENT_MAX_BYTES` (`too-large`) is skipped and listed with its reason; the format comes from the extension, never the client's content type. The same path with the same content is `unchanged` and starts no job; new content re-indexes only that document. Stored originals are re-checked against their hash before parsing.
- `UPLOAD_MAX_FILES` (default 100) caps the files in one request, so a folder goes in batches. Only the last batch carries `?complete=true`, which starts one index job, so a large folder is indexed once. Upload and file delete are refused (`409`) while the source has an active index job.
- Code uploads follow the same flow with a code repository: `POST /projects/:id/sources` with `{ kind: 'code_repository', origin: 'upload', name }` creates the source, and its files go to `POST /sources/:id/files`. Code is read from the content store with the exclusions, `.gitignore` rules found in the upload, chunking, and limits (`INGEST_MAX_FILE_BYTES`, `INGEST_MAX_TOTAL_BYTES`) of a linked folder. Built-in and custom excluded folders (`node_modules`, `dist`, `.git`) are skipped on arrival as `excluded-path`; every other file is kept, and the `.gitignore` rules apply when the files are indexed. A change of the embedding identity or of `CHUNKING_VERSION` re-indexes an uploaded source from its stored originals on the next re-index, without uploading again.
- In the web UI, an upload source has, under its "Details", a drop zone and "Upload files" and "Upload folder" buttons (a system file dialog, `webkitdirectory` for folders, and dropped folders read through `DataTransferItem.webkitGetAsEntry`). Before sending, the browser skips `.git`, `node_modules`, build output folders, and files over the size limit, and lists what it skipped; the server applies its own rules again. Files go in batches with progress per batch, and the last batch starts the index job.
- Failure modes: `400` invalid body, a `path` on an upload collection or none on a folder collection, a path outside the document roots (same message for a missing path, never echoed), an upload to a folder collection, a body that is not multipart, a `file` part without a `path` field before it, an invalid or repeated logical path (never echoed), or no files; `404` unknown collection or document, including the id of a codebase; `409` the folder is already registered as any source, a sync is already active, or (for `changes`) the folder is unavailable; `413` more than `UPLOAD_MAX_FILES` files; `503` no `DATABASE_URL`. A folder that moved or became unreadable, or an upload original that is missing or damaged, fails the job with a fixed summary. Nothing from a rejected upload is kept.
- Logs carry collection, document, and job ids, counts, and timings only; file paths, document text, and `DATA_DIR` locations are never logged.

The opt-in document evaluation indexes a synthetic documentation set (`libs/server/testing/eval/documents/corpus`, roles, permissions, permission matrices as CSV, workflows, glossary) and scores `documents/questions.v2.json` (42 questions; `questions.v1.json` is the set of the Stage 10 report), whose expected locations are locators (section, table rows, or lines). Its `permission-matrix` category asks which actions a role may do, which roles may do an action, and whether a role may do an action, over the CSV matrices. It writes `reports/documents-<label>.json` and `.md` next to the code reports.

```powershell
npm run db:test:up
$env:RUN_DOCUMENT_EVAL = 'true'; $env:EVAL_LABEL = 'stage10'
npx nx run api:test --skip-nx-cache --testPathPatterns=documents.eval
```

</details>

<details>
<summary><b>Retrieval</b></summary>

The `retrieval` module finds the chunks that answer a question. `RetrievalService.search({ query, sourceIds })` embeds the query (`embedQuery`), runs a pgvector cosine search and a full-text search, and fuses the two ranked lists with Reciprocal Rank Fusion (`1 / (RETRIEVAL_RRF_K + rank)`). It then drops chunks whose locator overlaps a better chunk of the same file and stops at `RETRIEVAL_MAX_CHUNKS` or `RETRIEVAL_MAX_CONTEXT_CHARS`. Each result carries its source id, name, and kind, relative path, title, content kind, locator, score, and which searches found it with their ranks.

- Both searches filter by `sourceIds` in SQL. An empty or unknown id list returns nothing, never every source.
- A locator says where a chunk sits in its file: `lines`, `section`, `page`, `table_rows`, `schema_entity`, or `image` (shape in `libs/shared/contracts`). It is checked by a CHECK constraint on its kind and parsed with zod when read, so a malformed row fails the request instead of reaching a prompt.
- Vector search compares only chunks embedded with the current embedding identity, and sets `hnsw.iterative_scan` and `hnsw.ef_search` for the query so the source filter cannot starve the HNSW scan.
- Full-text search is an OR query over lower-case alphanumeric terms from `chunks.search_terms`, so identifiers, camelCase parts, and dotted names match. A chunk containing the query as an adjacent phrase ranks first, which favors exact error strings. Terms are built by the app and bound as parameters, so query text cannot alter the SQL.
- `POST /search` with `{ query, projectId, sourceIds? }` (query up to 2000 characters; 1 to 20 `sourceIds` that must belong to the project) returns `{ results }` for inspecting retrieval. The server resolves the project to its sources. It returns `404` unless `RETRIEVAL_DEBUG_ENDPOINT=true`, and the token and loopback checks run first. Treat the response as source code.
- Failure modes: `503` when the embedding model is unavailable (there is no lexical-only fallback), when `DATABASE_URL` is unset, or when a query exceeds `DATABASE_STATEMENT_TIMEOUT_MS`; `400` for an invalid body or a source outside the project; `404` for an unknown project.
- Logs carry counts and timings only, never the query or chunk content.

#### Evaluation

`libs/server/testing/eval` holds a synthetic 30-file project (`corpus/`, no real code or secrets) and a versioned set of questions (`questions.v1.json`) with the expected file and line range for each. The set covers identifiers, snake_case names, error strings, paraphrases, and cross-file questions. A spec checks that every range exists and contains its anchor text, and that the corpus passes the secret scan.

`retrieval.eval.spec.ts` indexes the corpus into a dedicated `_eval_test` database with the real local embedding model, runs every question in vector, lexical, and hybrid mode, and writes `libs/server/testing/eval/reports/<label>.json` and `.md`. A result hits an expected location when it is in the same file and its locator overlaps the expected line range. The reports give Recall@5, Recall@10, MRR@10, p50 and p95 latency (including the query embedding for vector and hybrid), Recall@10 by category, indexing coverage, and the settings used. The result window is fixed at 10 chunks so Recall@10 can be measured; other `RETRIEVAL_*`, `CHUNK_*`, and `EMBEDDING_*` settings come from the environment, so a tuning run is the same command with different variables.

```powershell
npm run db:test:up
$env:RUN_RETRIEVAL_EVAL = 'true'; $env:EVAL_LABEL = 'baseline'
npx nx run api:test --skip-nx-cache --testPathPatterns=retrieval.eval
```

It needs the embedding runtime running with `EMBEDDING_MODEL` pulled and `TEST_DATABASE_URL` set, and it is skipped otherwise. The corpus is small, so absolute scores are optimistic; compare runs with each other, not with a target.

</details>

<details>
<summary><b>External retrieval (for the MCP server)</b></summary>

The `retrieval` module also serves external clients such as coding agents through the MCP server (decision 0018). These routes disclose source content, so every request goes through `DisclosurePolicyService` for the destination `external_client`, and the sources of private projects are excluded in SQL.

| Endpoint               | Body                                                                    | Success                                                                                                                                                            |
| ---------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /retrieve/scopes` |                                                                         | `200` `{ projects }`: the public projects (`id`, `name`), each with its `sources` (`id`, `name`, `kind`)                                                           |
| `POST /retrieve`       | `{ query, projectId?, sourceIds?, limit? }`                             | `200` `{ results, candidateCount, truncated }`; with no scope, the sources of every public project are searched; `sourceIds` narrows the search inside `projectId` |
| `POST /retrieve/grep`  | `{ pattern, mode?, caseSensitive?, pathGlob?, projectId?, sourceIds? }` | `200` `{ matches, totalHits, fileCount, truncated, files, searchedFiles, skippedPaths, failedFiles }`; scope as for `POST /retrieve`                               |

- All routes answer `404` unless `EXTERNAL_DISCLOSURE_ENABLED=true`. The loopback and token checks run first, so a caller without a token still gets `401` and cannot learn whether the routes exist.
- Evidence holds the project id and name, the source id, name, and kind, the relative path, title, content kind, locator, a formatted `location` such as `L10-L24`, and the content. It has no score, rank, chunk id, or path on disk.
- `POST /retrieve` returns a ranked list. `candidateCount` is the number of distinct chunks either search found before the limit; each search caps its own candidates (`RETRIEVAL_CANDIDATE_LIMIT`), so it is not a total. `truncated` is true when candidates were left out. `limit` (1 to 30) replaces `RETRIEVAL_MAX_CHUNKS` for the request, and the character budget grows with it.
- `POST /retrieve/grep` is the exhaustive counterpart. It searches the chunks of the code repositories among the allowed sources, one line at a time in SQL, and never document collections. Lines from overlapping chunks are counted once, and line numbers are file lines. `mode` `exact` is a plain substring, `word` a whole word, `regex` a PostgreSQL POSIX pattern (matched per line, so `^` and `$` anchor a line); matching ignores case unless `caseSensitive` is true. `pathGlob` uses `*` inside a folder, `**` across folders, and `?` for one character; a glob without `/` matches the file name at any depth, and with a glob `files` lists every indexed file it matches, with 0 hits where the pattern is missing. At most 500 hits and 200 files are listed, while `totalHits` and `fileCount` count all of them. A hit line is cut to 300 characters. `searchedFiles`, `skippedPaths`, and `failedFiles` come from the index, so an empty result is a statement about the indexed files only. The pattern is at most 200 characters on one line, runs as a bound parameter under a statement timeout of at most 10 seconds, and is never logged or echoed.
- Naming a private project, an unknown project, or a source that is not in the named public project gives `403` with one fixed message, so a client cannot probe for private projects or sources. The scope list holds no private project or source names and no paths.
- Limits are those of `POST /search`: a query up to 2000 characters and 1 to 20 unique source ids. Failure modes: `400` an invalid body, `sourceIds` without `projectId`, an unknown field, or for grep a regular expression that is not valid or takes too long (one fixed message each); `403` a project or source that may not be shared; `404` sharing is switched off; `503` the embedding model, the database, or a slow query, as for search.
- A project switched back to private is excluded on the next request. Logs carry counts only, never the query, pattern, names, or content.

</details>

<details>
<summary><b>Chat</b></summary>

The `chat` module answers a question from retrieved evidence through `GenerationService` and the chat port, cites it, and stores the conversation locally. See [decision 0013](docs/decisions/0013-chat-and-grounded-generation.md).

| Endpoint                    | Body or query                                          | Success                                                                  |
| --------------------------- | ------------------------------------------------------ | ------------------------------------------------------------------------ |
| `POST /chat`                | `{ question, projectId, sourceIds?, conversationId? }` | `200` `text/event-stream`: `meta`, `token`..., then `done` or `error`    |
| `GET /conversations`        | `?limit=1..100&cursor=`                                | `200` `{ items, nextCursor }`, most recently updated first               |
| `GET /conversations/:id`    | `?limit=1..100&cursor=`                                | `200` with the conversation and a page of messages (oldest first, cited) |
| `DELETE /conversations/:id` |                                                        | `204`; messages and citations are deleted with it                        |

- The `done` event holds the final `answer` (invalid citation markers removed), `status` (`complete`, `abstained`, or `unsupported` when the model answered without a valid citation), `citations` (`ordinal`, source, path, content kind, locator), `invalidCitations`, and `suggestions` for an abstained or unsupported answer. A citation is valid only if its number points at retrieved evidence whose chunk still exists in scope with the same path and locator.
- Retrieved text goes into the prompt as untrusted, delimited evidence, never in the system message. The model, runtime, and provider come from configuration only; a request that names one gets `400`.
- The prompt is fitted to `CHAT_CONTEXT_TOKENS` minus `CHAT_MAX_ANSWER_TOKENS` (about 3 characters per token): the lowest-ranked evidence is dropped first, and history gets what is left. Both values and `CHAT_TEMPERATURE` are sent to the runtime, so it never truncates the prompt on its own.
- Without evidence, or when the best vector similarity is below `CHAT_MIN_VECTOR_SIMILARITY` and no lexically matched chunk contains at least `CHAT_MIN_TERM_COVERAGE` of the question's terms, the API abstains without calling the model.
- Up to `CHAT_HISTORY_TURNS` earlier turns of the conversation (at most `CHAT_HISTORY_MAX_CHARS`) are sent as history, without their citation markers and without abstained turns. With `CHAT_REWRITE_FOLLOW_UPS`, a follow-up is first rewritten by the model into a standalone retrieval query (one extra call); the answer still uses the question as asked, and the rewritten query is never logged or stored.
- A finished exchange is stored in one transaction; a stopped or failed answer stores nothing. Conversations are kept until deleted unless `CHAT_RETENTION_DAYS` is set, which purges conversations not updated for that long at startup and daily. Citations keep their path and locator after re-indexing removes the chunk (`chunkId` becomes `null`).
- Failure modes, before the stream starts: `400` invalid body, a source outside the project, a question over `CHAT_MAX_QUESTION_CHARS`, or a bad cursor; `404` unknown project or conversation; `409` a conversation continued in another project (start a new chat); `429` while `CHAT_MAX_CONCURRENT` answers are generating; `503` inference unavailable, model missing, `CHAT_GENERATION_TIMEOUT_MS` exceeded, or no `DATABASE_URL`. After it starts, failures arrive as an `error` event with a fixed message. Closing the connection stops generation.
- Logs carry the conversation id, counts, citation counts, and timings only.

The web app (`npm run start:web`, then open http://localhost:4200) has a minimal chat: pick a project, ask, stop an answer, and open or delete earlier conversations. Choosing another project starts a new chat, because a conversation keeps the project of its first turn. Stage 17 builds the full UI. The header switches between light, dark, and system themes and between indigo, blue, and teal accents; both choices are kept in the browser's `localStorage`.

`chat.eval.spec.ts` indexes the evaluation corpus, asks every question of `questions.v1.json` plus the unanswerable questions of `chat-questions.v2.json` through `POST /chat` with the real local models, then asks the follow-up pairs of `chat-questions.v2.json` in one conversation each. It writes `reports/chat-<label>.json` and `.md`: citation validity, answers that cite an expected location (a groundedness proxy), abstention on unanswerable and answerable questions, follow-ups that cite an expected location, latency, and a table for a manual groundedness review. Use it to tune `CHAT_MIN_VECTOR_SIMILARITY` and `CHAT_MIN_TERM_COVERAGE`.

```powershell
npm run db:test:up
$env:RUN_CHAT_EVAL = 'true'; $env:EVAL_LABEL = 'stage-9'
npx nx run api:test --skip-nx-cache --testPathPatterns=chat.eval
```

</details>

<details>
<summary><b>Local inference</b></summary>

Embeddings and chat run in a local runtime, [Ollama](https://ollama.com) by default. Install it, then pull the default models:

```bash
ollama pull bge-m3              # embeddings, 1024 dimensions
ollama pull qwen2.5-coder:7b    # chat, about 8 GB of RAM or VRAM
```

The `privacy` module is the only code that makes outbound requests. `INFERENCE_BASE_URL` must be an `http` URL on `localhost`, `127.0.0.1`, or `::1` without credentials, path, query, or fragment; `localhost` must resolve to loopback only and is pinned to the resolved IP. Redirects are never followed. See [decision 0005](docs/decisions/0005-models-and-egress-policy.md).

The runtime (Ollama today) is a plug-in. All of its code lives in one folder, `modules/inference/adapters/ollama/`, and the rest of the API only knows the ports:

```text
EmbeddingsService / GenerationService / InferenceHealthService   (runtime-agnostic)
        │ inject EMBEDDING_PORT, CHAT_PORT, RUNTIME_HEALTH_PORT
        ▼
InferenceModule ── INFERENCE_RUNTIME=ollama ──► adapters/ollama/ (OllamaAdapter)
        │
        ▼
PrivacyModule: EgressHttpClient (loopback only) ──► local runtime
```

- `EmbeddingsService.embedDocuments(texts)` and `embedQuery(text)` (module `embeddings`) add the configured document or query prefix, batch, retry transient failures, and check vector sizes against `EMBEDDING_DIMENSIONS`. The Ollama adapter rejects input that exceeds the model context instead of truncating it.
- `GenerationService.complete(messages)` and `.stream(messages)` (module `generation`) never retry and never fall back to another runtime. `.streamGroundedAnswer({ question, evidence, history })` builds the chat prompt.
- `GET /health` also reports `inference` (`runtime`, `status`, and availability of each configured model) and returns 503 `degraded` when the runtime is unreachable or a model is missing.
- Only `inference/constants/runtime-adapters.ts` may import an adapter, and adapter folders cannot import each other; lint enforces both. To add a runtime, see decision 0005.
- Switching runtime means setting `INFERENCE_RUNTIME`, `EMBEDDING_MODEL`, and `CHAT_MODEL` together, because each runtime names models its own way.

Failure modes: an invalid `INFERENCE_BASE_URL`, `INFERENCE_PROVIDER`, or `INFERENCE_RUNTIME` stops the API at startup with a message that does not echo the value; at runtime, unavailable inference, a missing model, or a rejected request returns 503 with a fixed message.

To check the services against the runtime configured in your environment (skipped by default):

```powershell
$env:RUN_INFERENCE_SMOKE='true'; npx nx run api:test --testPathPatterns=inference.smoke
```

</details>

<details>
<summary><b>Environment variables</b></summary>

Configuration is validated at startup; invalid values stop the API. See [.env.example](.env.example).

| Variable                                                                                                       | Default                      | Notes                                                                                           |
| -------------------------------------------------------------------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------- |
| `API_HOST`                                                                                                     | `127.0.0.1`                  | Must be a loopback address                                                                      |
| `API_PORT`                                                                                                     | `3000`                       |                                                                                                 |
| `API_TOKEN_FILE`                                                                                               | `.local/api-token.secret`    | Bearer token file, created on first start; relative to the working directory                    |
| `LOG_LEVEL`                                                                                                    | `log`                        | `error`, `warn`, `log`, `debug`, or `verbose`                                                   |
| `LOG_FORMAT`                                                                                                   | `text`                       | `text` or `json` (one JSON object per line)                                                     |
| `DATABASE_URL`                                                                                                 | unset                        | PostgreSQL connection string; `/health` is degraded if unset                                    |
| `TEST_DATABASE_URL`                                                                                            | unset                        | Integration tests only; database name must end in `_test`                                       |
| `DATABASE_POOL_MAX`                                                                                            | `10`                         | Connections in the pool (1 to 100); must exceed `INDEXING_EMBED_CONCURRENCY`                    |
| `DATABASE_IDLE_TIMEOUT_MS`                                                                                     | `10000`                      | Idle connections close after this long (1000 to 3600000)                                        |
| `DATABASE_STATEMENT_TIMEOUT_MS`                                                                                | `30000`                      | Slower statements are cancelled and the API answers `503` (1 to 600000)                         |
| `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`, `POSTGRES_TEST_DB`, `POSTGRES_TEST_PORT` | see `.env.example`           | Read by `docker-compose.yml` only                                                               |
| `ALLOWED_REPO_ROOTS`                                                                                           | your home directory          | Platform path delimiter (`;` on Windows); a missing folder allows nothing                       |
| `ALLOWED_DOCUMENT_ROOTS`                                                                                       | your home directory          | Same rules as `ALLOWED_REPO_ROOTS`, for document folders                                        |
| `HOST_PATH_PREFIX`, `CONTAINER_PATH_PREFIX`                                                                    | unset                        | Set together by the Docker stack: host paths you paste are read from the mount                  |
| `SOURCES_DIR`                                                                                                  | your home directory          | `npm start` only: host folder mounted read-only into the API container                          |
| `WEB_PORT`                                                                                                     | `28731`                      | `npm start` only: loopback port of the web UI                                                   |
| `REPO_REQUIRE_GIT_DIR`                                                                                         | `true`                       | Require a `.git` directory when registering a repository                                        |
| `INFERENCE_PROVIDER`                                                                                           | `local`                      | Only `local` exists; any other value stops the API                                              |
| `INFERENCE_RUNTIME`                                                                                            | `ollama`                     | Selects the runtime adapters; only `ollama` exists                                              |
| `INFERENCE_BASE_URL`                                                                                           | `http://127.0.0.1:11434`     | Ollama; `http` on `localhost`, `127.0.0.1`, or `::1` only, no path or login                     |
| `EMBEDDING_MODEL`                                                                                              | `bge-m3`                     | Ollama model name                                                                               |
| `CHAT_MODEL`                                                                                                   | `qwen2.5-coder:7b`           | Ollama model name                                                                               |
| `INFERENCE_TIMEOUT_MS`                                                                                         | `30000`                      | Per request; idle time between chunks when streaming (1000 to 600000)                           |
| `INFERENCE_MAX_RETRIES`                                                                                        | `2`                          | Embeddings only: network errors, timeouts, 5xx (0 to 5)                                         |
| `EMBEDDING_BATCH_SIZE`                                                                                         | `32`                         | Texts per embedding request (1 to 256)                                                          |
| `EMBEDDING_DIMENSIONS`                                                                                         | `1024`                       | Must match the `vector` column; changing it needs a migration and re-index                      |
| `EMBEDDING_QUERY_PREFIX`                                                                                       | empty                        | Prepended to search queries, as written; `bge-m3` needs none                                    |
| `EMBEDDING_DOCUMENT_PREFIX`                                                                                    | empty                        | Prepended to indexed text; changing it re-embeds everything on the next run                     |
| `INGEST_MAX_FILE_BYTES`                                                                                        | `524288`                     | Larger files are skipped (`too-large`); at least 1024                                           |
| `INGEST_MAX_TOTAL_BYTES`                                                                                       | `104857600`                  | Total bytes indexed per repository; must be at least the file limit                             |
| `INGEST_LANGUAGES`                                                                                             | unset (all known)            | Comma-separated language ids to index; an unknown id stops the API at startup                   |
| `INGEST_EXCLUDE_PATTERNS`                                                                                      | empty                        | Comma-separated `.gitignore` patterns added to the built-in exclusions                          |
| `CHUNK_MAX_CHARS`                                                                                              | `2000`                       | Largest chunk in characters (200 to 20000)                                                      |
| `CHUNK_OVERLAP_CHARS`                                                                                          | `200`                        | Overlap between windows of a split symbol; must be below `CHUNK_MAX_CHARS`                      |
| `INDEXING_EMBED_CONCURRENCY`                                                                                   | `2`                          | Files embedded in parallel within one index job (1 to 8, below the pool size)                   |
| `EXTERNAL_DISCLOSURE_ENABLED`                                                                                  | `false`                      | Master switch: `true` lets `shareable` sources go to external clients                           |
| `RETRIEVAL_CANDIDATE_LIMIT`                                                                                    | `40`                         | Chunks each search contributes before fusion (1 to 200)                                         |
| `RETRIEVAL_MAX_CHUNKS`                                                                                         | `8`                          | Most chunks returned (1 to 50, not above the candidate limit)                                   |
| `RETRIEVAL_MAX_CONTEXT_CHARS`                                                                                  | `12000`                      | Most characters of chunk content returned; at least `CHUNK_MAX_CHARS`                           |
| `RETRIEVAL_RRF_K`                                                                                              | `60`                         | Reciprocal Rank Fusion constant (1 to 1000)                                                     |
| `RETRIEVAL_HNSW_EF_SEARCH`                                                                                     | `100`                        | pgvector `hnsw.ef_search` per vector query (1 to 1000)                                          |
| `RETRIEVAL_DEBUG_ENDPOINT`                                                                                     | `false`                      | `true` exposes `POST /search`; otherwise it answers `404`                                       |
| `CAA_API_URL`                                                                                                  | `http://localhost:28731/api` | MCP server only: the API it calls; `http` on `localhost`, `127.0.0.1`, or `::1`, a path allowed |
| `CAA_API_TOKEN_FILE`                                                                                           | unset                        | MCP server only: token file read for every request; unset for the Docker stack                  |
| `CHAT_MAX_QUESTION_CHARS`                                                                                      | `4000`                       | Longer questions get `400` (100 to 20000)                                                       |
| `CHAT_HISTORY_TURNS`                                                                                           | `4`                          | Earlier question and answer pairs sent as history (0 to 20)                                     |
| `CHAT_HISTORY_MAX_CHARS`                                                                                       | `4000`                       | Most characters of history; older turns are dropped first                                       |
| `CHAT_MAX_CONCURRENT`                                                                                          | `1`                          | Answers generated at once; more get `429` (1 to 4)                                              |
| `CHAT_GENERATION_TIMEOUT_MS`                                                                                   | `120000`                     | Wall time for one chat request, retrieval included (1000 to 1800000)                            |
| `CHAT_MIN_VECTOR_SIMILARITY`                                                                                   | `0.5`                        | Abstain below this best cosine similarity unless a lexical match covers enough terms            |
| `CHAT_MIN_TERM_COVERAGE`                                                                                       | `0.5`                        | Share of question terms one lexically matched chunk must contain (0 to 1)                       |
| `CHAT_CONTEXT_TOKENS`                                                                                          | `8192`                       | Model context window for prompt and answer; the prompt is fitted to it (2048 to 131072)         |
| `CHAT_MAX_ANSWER_TOKENS`                                                                                       | `1024`                       | Longest answer in tokens (64 to 16384, at most half the context)                                |
| `CHAT_TEMPERATURE`                                                                                             | `0.1`                        | Sampling temperature for answers and rewrites (0 to 2)                                          |
| `CHAT_REWRITE_FOLLOW_UPS`                                                                                      | `true`                       | Rewrite follow-ups into a standalone retrieval query with one extra model call                  |
| `CHAT_RETENTION_DAYS`                                                                                          | unset (keep)                 | Delete conversations not updated for this many days                                             |

</details>

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Private project. All rights reserved.
