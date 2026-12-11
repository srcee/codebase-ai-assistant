# Stage 20 — Source Privacy Modes and MCP Retrieval (post-V1)

**Goal:** Let users mark sources as shareable, enforce that choice in one central policy, and let coding agents (Claude Code, Copilot, Claude Desktop) search shareable sources through MCP while writing the answers themselves.

**Status:** Slices 1 to 4 implemented (decisions 0017 and 0018 accepted); the manual smoke test is open

**Prerequisites:** Stages 7-9 (retrieval, sources and projects, locators), decision 0016 (Docker stack). It does not depend on Stages 11-19. It also prepares hosted inference, which will be a separate stage and decision reusing `DisclosurePolicyService`.

The stage ships in four slices, one PR each. Each slice leaves the product working and local-only by default.

## Slice 1: privacy mode and the disclosure policy

1. Accept decision 0017. Update section 11 of `docs/Codebase_RAG_Assistant_Project_Context.md` and `.github/copilot-instructions.md` with the new rule.
2. Schema (`libs/server/database/src/lib/schema/sources/`):
   - Extend `sources_privacy_mode_check` to `('local', 'shareable')`.
   - Add a nullable `privacy_mode_changed_at` column.
   - Run `drizzle-kit generate`, review the SQL, and update the source factory.
3. Config (`libs/server/config`): `EXTERNAL_DISCLOSURE_ENABLED` (boolean, default `false`). Add it to `.env.example` with a comment on what it allows.
4. Contracts: `PrivacyMode`, `DisclosureDestination` (`external_client`), and `privacyMode` on the codebase, document collection, and project responses. Projects get a derived `effectiveMode`, plus shareable and local source counts.
5. Privacy module:
   - `services/disclosure-policy.service.ts`: `disclosableSources(destination, sourceIds)` returns `{ sourceIds, excludedCount }`, and an empty result when the switch is off.
   - The destination list lives in `constants/disclosure-destinations.ts`.
6. Privacy mode endpoint: `PUT /sources/:id/privacy-mode` `{ mode, confirmName }`.
   - It needs `confirmName` equal to the source name for `shareable`, and nothing for `local`.
   - It answers `404` for an unknown id.
   - It logs the id and both modes.
   - Registration, update, sync, and upload DTOs reject a `privacyMode` field.
7. Remove the assertion in `to-document-collection-response.spec.ts` that the mode is absent, and assert the mode is present instead.

## Slice 2: web UI

1. A Private or Public badge on every source in the sources view, the scope picker, and project details. A project shows its effective mode and "n of m sources public".
2. A "Make public" action with a dialog that explains where content may go, notes the master switch, and requires typing the source name. "Make private" works immediately, with a note that content already shared cannot be recalled.
3. When `EXTERNAL_DISCLOSURE_ENABLED` is off, the badge stays visible and a hint says sharing is disabled on this machine. `GET /settings` reports the switch (`{ externalDisclosureEnabled }`, token required), without paths.

## Slice 3: external retrieval routes

1. Accept decision 0018.
2. Shared loopback URL check: move the rules of `modules/privacy/utils/validate-inference-base-url.ts` into a shared lib function with an option to allow a path. API behavior and specs stay the same.
3. Contracts: `RetrieveRequest`, `RetrieveResponse` (`results`, `excludedSourceCount`), `RetrievedEvidence` (no score or rank fields), and `RetrieveScopesResponse`.
4. Retrieval module:
   - `guards/external-disclosure-enabled.guard.ts`: `404` when the switch is off.
   - `services/external-scope.service.ts`: resolves the request with `SearchScopeService`, filters it through `DisclosurePolicyService`, and gives `403` when a `local` source is named directly.
   - `controllers/retrieve.controller.ts`: `GET /retrieve/scopes` and `POST /retrieve`, with the same DTO limits as `SearchRequestDto`.
   - `mappers/to-retrieved-evidence.ts`, with the formatted location from `formatLocator`. Move that function to a shared place if module boundaries require it.
   - Log the counts only. The request middleware already logs route, status, and duration.
5. Bruno requests for both routes.

## Slice 4: MCP server

1. `apps/mcp` (Nx Node app, tag `scope:server`). Add `@modelcontextprotocol/sdk`, pinned exactly.
2. Config:
   - `CAA_API_URL`: default `http://localhost:28731/api`, checked with the shared loopback function.
   - `CAA_API_TOKEN_FILE`: optional, read for each request.
   - Invalid config exits with a fixed message on stderr.
3. `api-client`:
   - It is the only module that calls `fetch`. ESLint rejects `fetch` and `node:http(s)` elsewhere in the app.
   - Requests have a timeout and use `redirect: 'error'`.
   - It maps `401`, `403`, `404`, and `503` to actionable tool errors, for example "sharing is disabled; set EXTERNAL_DISCLOSURE_ENABLED=true and mark sources public".
4. Tools:
   - `list_scopes`.
   - `search(query, project?, sources?)`, with name-or-id resolution and an "ambiguous name" error that lists the candidates.
5. Result formatter:
   - An untrusted-content notice, and a partial-scope line when sources were excluded.
   - Evidence blocks with a random boundary token, source, path, and location.
   - The same data as `structuredContent`.
6. stdio transport. Logs go to stderr only, with tool name, status, duration, and counts. Build to a single runnable file (`dist/apps/mcp/main.js`).
7. README section "Use from coding agents":
   - Turn on the switch, mark sources public, build, and register: `claude mcp add codebase-ai --scope user -- node <repo>/dist/apps/mcp/main.js`, with `CAA_API_URL` and `CAA_API_TOKEN_FILE` for development.
   - A note on where shared content goes.
   - A committed `.mcp.json` example for this repository, with no token in it.

## Tests

- **Schema and config:** the CHECK rejects unknown modes, new sources default to `local`, and the switch defaults to `false`.
- **Disclosure policy (unit):**
  - The switch off returns nothing.
  - Only `shareable` ids pass.
  - `excludedCount` is correct.
  - Unknown ids are excluded.
  - An unknown destination does not compile.
- **Privacy mode endpoint:**
  - A missing or wrong `confirmName` is rejected.
  - Changing to `local` needs no confirmation.
  - Other DTOs reject a mode field.
  - The log holds the id and modes, never the name.
- **Retrieval routes (integration):**
  - The switch off gives `404`. Without the token, `401` comes before `404`.
  - A mixed project returns only shareable chunks with the right `excludedSourceCount`.
  - Naming a `local` source gives `403`.
  - Scopes list no `local` names and no paths.
  - A source switched to `local` is excluded on the next request.
  - No scores or ranks are returned.
- **Shared URL check:** the existing `validate-inference-base-url` cases pass against the moved function, plus the path option.
- **MCP (unit, API stubbed with `FakeLoopbackServer`):**
  - Tool schemas are valid.
  - Name resolution handles unknown and ambiguous names.
  - Each status code maps to its message.
  - The formatter uses one random token per call and treats a fake end marker inside content as content.
  - A remote `CAA_API_URL` is rejected at startup.
  - The token is sent as a bearer header and never written to stderr.
- **Privacy regression:**
  - A canary in a `local` fixture source never appears in any external route response, MCP output, or log, including when it sits in the same project as a shareable source.
  - A canary in a `shareable` source appears in the tool result but not in logs.
  - The MCP server opens no connection except the configured loopback API.
- **Manual smoke test:**
  - Claude Code registered against the Docker stack answers a question about a public project and cites `path:lines`.
  - It reports a partial scope for a mixed project.
  - It gets nothing for a private source.

## Definition of Done

- Decisions 0017 and 0018 accepted. The privacy rule is updated in the project context, the copilot instructions, and the README.
- With default settings nothing changes: all sources are `local`, the external routes answer `404`, and the MCP server reports that sharing is disabled.
- Lint, test, and build pass for `api`, `web`, `mcp`, and the touched libs. The manual smoke test passes in development and in the Docker stack.

## Out of scope

- Hosted inference for chat. It needs its own stage and decision, reuses `DisclosurePolicyService` with destination `hosted_inference`, and must decide how mixed scopes and existing conversations are handled.
- Running the MCP server in a container or over HTTP transport.
- Suggesting a mode from git remotes or licenses. A mode is only ever set by the user.
- Tools that index, sync, register, upload, chat, change privacy modes, or read files outside indexed chunks.
- Mapping container paths back to host paths.
