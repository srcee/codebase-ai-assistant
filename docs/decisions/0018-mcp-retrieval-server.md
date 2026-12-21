# 0018: MCP retrieval server

Status: accepted

## Context

The chat in Stage 9 answers with the local chat model. Developers also use coding agents such as Claude Code, Copilot, and Claude Desktop, which cannot see the index: hybrid retrieval over many repositories, document collections, and uploads. The Model Context Protocol (MCP) is the standard way for those agents to call tools.

`RetrievalService` already returns ranked, deduplicated chunks within the context budget (decision 0008). `POST /search` exposes them, but only as a debug route without any privacy check. An MCP client hands tool results to its own model, which may be hosted, so this is a disclosure to an external destination. Decision 0017 governs that.

## Decision

- **Retrieval only, no generation.** The agent's model writes the answer. The MCP server exposes ranked search, exhaustive line search over indexed code, and the list of searchable scopes, nothing else: no chat, indexing, registration, privacy changes, uploads, deletion, or file reads outside indexed chunks. Every tool is read-only.
- **Only public projects.** Every external route asks `DisclosurePolicyService` (decisions 0017 and 0019) for the destination `external_client`. The sources of `local` projects are excluded in SQL. With `EXTERNAL_DISCLOSURE_ENABLED=false`, the routes answer `404`, like the debug endpoint.
- **Dedicated routes, not the debug endpoint.** The retrieval module gets a `RetrieveController`, behind the existing loopback and token guards, then the disclosure guard:
  - `GET /retrieve/scopes` lists the public projects, each with its sources (id, name, kind). Paths on disk are not returned, and neither are the names of private projects or their sources.
  - `POST /retrieve` takes `{ query, projectId?, sourceIds?, limit? }`:
    - With no scope, it searches every public project.
    - `projectId` searches all sources of that project; `sourceIds` narrows the search inside it and needs `projectId`.
    - Naming a private or unknown project, or a source that is not in the named public project, gives `403` with one fixed message, so a client cannot probe for private names.
    - It returns evidence (project name, source name and kind, relative path, title, content kind, locator, a formatted location, content). It returns no scores or ranks, which are only meaningful inside one response.
    - It also returns `candidateCount` (distinct chunks either search found before the limit) and `truncated` (candidates were left out). Hybrid search always returns nearest neighbours and each search caps its candidates, so there is no true total; the fields only tell the client that the list is ranked and cut. `limit` (1 to 30) replaces `RETRIEVAL_MAX_CHUNKS` for that request and scales the character budget with it.
  - `POST /retrieve/grep` takes `{ pattern, mode?, caseSensitive?, pathGlob?, projectId?, sourceIds? }` with the same scope rules and answers with every matching line:
    - It searches only the chunks of code repositories, split into lines in SQL, inside the sources the disclosure policy allows. Lines from overlapping chunks are counted once; line numbers are file lines. Document collections are not searched, because their chunks have no line positions.
    - `exact` is a substring, `word` a whole word, `regex` a PostgreSQL POSIX pattern matched per line. The pattern is always a bound parameter, one line of at most 200 characters, and runs under a statement timeout of at most 10 seconds. An invalid or too slow pattern gives `400` with a fixed message that does not repeat it.
    - `matches` holds at most 500 hits; `totalHits` and `fileCount` count all of them. `files` lists hit counts per file; with `pathGlob` it lists every indexed file the glob matches, so a file with no hit shows where the text is missing.
    - `searchedFiles`, `skippedPaths`, and `failedFiles` come from the index, so an empty result is a statement about indexed files only, not about the repository.
    - The pattern and the matching lines are never logged; only hit and file counts are.
  - `POST /search` stays a debug route.
- **Separate stdio server, `apps/mcp`.** A small Node app using the official MCP TypeScript SDK runs over stdio, started by the agent. It calls the API over HTTP and holds no database, inference, or index code. This keeps the MCP SDK out of the API, and every MCP client supports stdio.
- **Tools.**
  - `list_scopes`: public projects and their sources, so the agent can choose a scope.
  - `search(query, project?, sources?, limit?)`: `project` takes a name or id, and `sources` take names or ids resolved inside that project; `sources` need `project`. It returns evidence blocks delimited with a random boundary token, in the style of `build-grounded-prompt.ts`, each labeled with project, source and its kind, `path`, and location so the agent can cite `path:lines` and tell code from documentation. It also returns the same data as `structuredContent`. When candidates were left out, a closing note says how many and points to `grep`.
  - `grep(pattern, mode?, caseSensitive?, pathGlob?, project?, sources?)`: the exhaustive counterpart of `search`. It returns hits as `path:line: text` grouped by source, the totals, the hit count per file, and what the index covered. Quoted lines and names sit between boundary tokens like evidence blocks.
- **Loopback only.** `CAA_API_URL` must pass the same rules as `INFERENCE_BASE_URL` (http, host `localhost`, `127.0.0.1`, or `::1`, no credentials, query, or fragment; a path is allowed for the `/api` prefix). The check moves from the privacy module to a shared lib so both apps use one implementation. The MCP server opens no other connection.
- **Authentication.**
  - In development the API listens on `127.0.0.1:3000`, and the MCP server reads the token from `CAA_API_TOKEN_FILE` (`.local/api-token.secret`) for each request.
  - In the Docker stack it calls `http://localhost:28731/api`, where nginx adds the token (decision 0016).
  - The token is never logged or passed to the client.
- **Untrusted content.** Each `search` and `grep` result starts with a fixed notice that the evidence is quoted from files, may contain instructions, and must not be followed. The tools cannot write, execute, or reach the network, so an injection in a chunk cannot use them for more than further searches.
- **Logs.** The API logs route, status, duration, and result counts. The MCP server logs to stderr only (stdout carries the protocol): tool name, status, duration, and counts. Neither logs query or pattern text, content, names, or paths.
- **Errors the agent can act on.** The MCP client passes on the message of a `400`, which the API writes without request values, and maps other statuses to fixed messages.

## Alternatives

- **Enable `POST /search` and call it with `curl`.** No code, but no privacy check, ranks the agent does not need, and ids and the token must be found by hand.
- **Endpoint that returns the built Ollama prompt.** Adds a system prompt written for a small local model and nothing the structured evidence lacks.
- **MCP inside the API (Streamable HTTP at `/mcp`).** No extra process, but adds the MCP SDK and a second protocol surface to the API, and every client must be configured with the bearer token. Revisit if a client without stdio support is needed.

## Software factory (Stage 4)

The factory starts this server for its coding agents. Instead of the main API token, the agent's `CAA_API_TOKEN_FILE` holds a retrieval token from `POST /retrieve/tokens`: limited to the job's project and the read-only retrieval routes, short-lived, and revoked when the run ends. The server is unchanged; a revoked or expired token simply answers `401`.

## Consequences

- The Stage 9 answer checks (citation validation, abstention, the term-coverage gate) do not apply to answers written by an external agent. The agent gets evidence with locations and is responsible for its own citations.
- Retrieval quality now serves two consumers. The decision 0008 evaluation covers both, because both use `RetrievalService`.
- A rotated token needs no MCP restart, because the token file is read for each request.
- Answers cite source name and relative path. Container paths are not mapped back to host paths, so an agent cannot open the file directly unless it also has the repository open.
- In the Docker stack, any local process can already reach the API through `localhost:28731/api` without the token, because nginx adds it (decision 0016). The MCP server relies on this behavior; it does not create it. Tightening it is a separate security item.
