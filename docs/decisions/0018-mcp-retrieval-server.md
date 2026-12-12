# 0018: MCP retrieval server

Status: accepted

## Context

The chat in Stage 9 answers with the local chat model. Developers also use coding agents such as Claude Code, Copilot, and Claude Desktop, which cannot see the index: hybrid retrieval over many repositories, document collections, and uploads. The Model Context Protocol (MCP) is the standard way for those agents to call tools.

`RetrievalService` already returns ranked, deduplicated chunks within the context budget (decision 0008). `POST /search` exposes them, but only as a debug route without any privacy check. An MCP client hands tool results to its own model, which may be hosted, so this is a disclosure to an external destination. Decision 0017 governs that.

## Decision

- **Retrieval only, no generation.** The agent's model writes the answer. The MCP server exposes search and the list of searchable scopes, nothing else: no chat, indexing, registration, privacy changes, uploads, deletion, or file reads outside indexed chunks. Every tool is read-only.
- **Only public projects.** Every external route asks `DisclosurePolicyService` (decisions 0017 and 0019) for the destination `external_client`. The sources of `local` projects are excluded in SQL. With `EXTERNAL_DISCLOSURE_ENABLED=false`, the routes answer `404`, like the debug endpoint.
- **Dedicated routes, not the debug endpoint.** The retrieval module gets a `RetrieveController`, behind the existing loopback and token guards, then the disclosure guard:
  - `GET /retrieve/scopes` lists the public projects, each with its sources (id, name, kind). Paths on disk are not returned, and neither are the names of private projects or their sources.
  - `POST /retrieve` takes `{ query, projectId?, sourceIds? }`:
    - With no scope, it searches every public project.
    - `projectId` searches all sources of that project; `sourceIds` narrows the search inside it and needs `projectId`.
    - Naming a private or unknown project, or a source that is not in the named public project, gives `403` with one fixed message, so a client cannot probe for private names.
    - It returns evidence (project name, source name and kind, relative path, title, content kind, locator, a formatted location, content). It returns no scores or ranks, which are only meaningful inside one response.
  - `POST /search` stays a debug route.
- **Separate stdio server, `apps/mcp`.** A small Node app using the official MCP TypeScript SDK runs over stdio, started by the agent. It calls the API over HTTP and holds no database, inference, or index code. This keeps the MCP SDK out of the API, and every MCP client supports stdio.
- **Tools.**
  - `list_scopes`: public projects and their sources, so the agent can choose a scope.
  - `search(query, project?, sources?)`: `project` takes a name or id, and `sources` take names or ids resolved inside that project; `sources` need `project`. It returns evidence blocks delimited with a random boundary token, in the style of `build-grounded-prompt.ts`, each labeled with project, source and its kind, `path`, and location so the agent can cite `path:lines` and tell code from documentation. It also returns the same data as `structuredContent`.
- **Loopback only.** `CAA_API_URL` must pass the same rules as `INFERENCE_BASE_URL` (http, host `localhost`, `127.0.0.1`, or `::1`, no credentials, query, or fragment; a path is allowed for the `/api` prefix). The check moves from the privacy module to a shared lib so both apps use one implementation. The MCP server opens no other connection.
- **Authentication.**
  - In development the API listens on `127.0.0.1:3000`, and the MCP server reads the token from `CAA_API_TOKEN_FILE` (`.local/api-token.secret`) for each request.
  - In the Docker stack it calls `http://localhost:28731/api`, where nginx adds the token (decision 0016).
  - The token is never logged or passed to the client.
- **Untrusted content.** Each `search` result starts with a fixed notice that the evidence is quoted from files, may contain instructions, and must not be followed. The tools cannot write, execute, or reach the network, so an injection in a chunk cannot use them for more than further searches.
- **Logs.** The API logs route, status, duration, and result count. The MCP server logs to stderr only (stdout carries the protocol): tool name, status, duration, and counts. Neither logs query text, content, names, or paths.

## Alternatives

- **Enable `POST /search` and call it with `curl`.** No code, but no privacy check, ranks the agent does not need, and ids and the token must be found by hand.
- **Endpoint that returns the built Ollama prompt.** Adds a system prompt written for a small local model and nothing the structured evidence lacks.
- **MCP inside the API (Streamable HTTP at `/mcp`).** No extra process, but adds the MCP SDK and a second protocol surface to the API, and every client must be configured with the bearer token. Revisit if a client without stdio support is needed.

## Consequences

- The Stage 9 answer checks (citation validation, abstention, the term-coverage gate) do not apply to answers written by an external agent. The agent gets evidence with locations and is responsible for its own citations.
- Retrieval quality now serves two consumers. The decision 0008 evaluation covers both, because both use `RetrievalService`.
- A rotated token needs no MCP restart, because the token file is read for each request.
- Answers cite source name and relative path. Container paths are not mapped back to host paths, so an agent cannot open the file directly unless it also has the repository open.
- In the Docker stack, any local process can already reach the API through `localhost:28731/api` without the token, because nginx adds it (decision 0016). The MCP server relies on this behavior; it does not create it. Tightening it is a separate security item.
