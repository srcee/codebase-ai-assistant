# Stage 21 — Projects, Linked Folders, Uploads, and MCP over Projects

**Goal:** Make the project the unit of work and of privacy. Add repositories and documentation to a project without typing paths, re-index them like a `git pull`, drop in files and whole folders, and search public projects from Claude through MCP.

**Status:** Complete. All four slices are implemented and decision 0019 is accepted.

**Prerequisites:** Stage 20 (privacy policy, retrieval routes, MCP server), decisions 0009, 0010, 0017, 0018. Decision 0019 is accepted in Slice 1.

The stage ships in four slices, one PR each. Each slice leaves the product working and local-only by default.

## Slice 1: projects and project privacy

1. Accept decision 0019. Update decisions 0009 and 0017 status lines, section 11 of the project context, `.github/copilot-instructions.md`, and the README privacy sections.
2. Schema (`libs/server/database/src/lib/schema/`):
   - `projects`: add `privacy_mode` (`local`, `shareable`; CHECK; default `local`) and nullable `privacy_mode_changed_at`.
   - `sources`: add required `project_id` (FK to `projects`, cascade delete). Drop `privacy_mode`, `privacy_mode_changed_at`, and the `project_sources` table.
   - `sources.origin` applies to both kinds: `folder` (linked) or `upload`. Code repositories registered today become `folder`.
   - Migration: link every source to the oldest project it belongs to; create a project named after each source that has none. A project is `shareable` only if every source it receives was `shareable`. Review the generated SQL, add the data steps to the same migration, and update the factories.
3. Contracts: `privacyMode` on `ProjectResponse`; `projectId` and `origin` on codebase and collection responses. Remove `effectiveMode`, the source counts, and the source-level privacy types.
4. API:
   - `POST /projects` and `PATCH /projects/:id` keep name and description; there is no source list in the body anymore.
   - `PUT /projects/:id/privacy-mode` `{ mode, confirmName }`, same rules and logging as the old source route (id and both modes, never the name). Remove `PUT /sources/:id/privacy-mode`.
   - Registration and upload routes require `projectId`. A source cannot move between projects in this stage.
   - `DisclosurePolicyService` decides by project mode. `GET /retrieve/scopes` and `POST /retrieve` keep their routes; their shapes change in Slice 4.
   - Chat and `POST /search` take `projectId` and optional `sourceIds` inside that project. A source outside the project gives `400`. A conversation keeps the project of its first turn; a different project gives `409` with "start a new chat".
5. Web:
   - A Projects view replaces the Sources view: list, create, rename, delete (with confirmation), and the privacy control with the typed project name.
   - Each project lists its sources grouped by kind (Code, Documentation) with their status and a "linked" or "uploaded" label.
   - The chat scope picker lists projects only, with their Private or Public badge. Choosing another project starts a new chat.

## Slice 2: linked folders and re-index

1. Folder browser API (`modules/codebases`, shared with collections):
   - `GET /folders/roots` lists the allowed roots with an id and a label (for example "Home"), never the absolute path.
   - `GET /folders?root=<id>&path=<relative>` lists child folder names only (no files), with a flag for "contains `.git`". It applies the path policy: no symlinks out of the root, no hidden or secret folders, a cap on entries.
   - Both answer only on loopback with the token, like every route.
2. Registration: `POST /projects/:id/sources` `{ kind, root, path, name? }` for a linked folder of either kind. `REPO_REQUIRE_GIT_DIR` keeps applying to code. The response carries the path relative to its root.
3. Re-index:
   - `POST /sources/:id/index` re-reads one source; `POST /projects/:id/index` queues every linked source of the project, one job each.
   - Only changed files are parsed and embedded (existing hashes and embedding identity).
   - A file that is gone is deleted with its chunks and listed in the job's issues with the reason `removed` and its relative path. The UI shows these after the run, so a moved file can be added again.
   - A missing or unreadable folder fails the job with `source-unavailable` and removes nothing.
4. Relink: `PUT /sources/:id/location` `{ root, path }` points a linked source at a new folder; the next re-index embeds only files whose content changed.
5. Web: "Add folder" opens the folder browser, then asks for the kind (Code or Documentation) and an optional name. Each linked source and each project gets a Re-index button, and the job panel shows removed files.

## Slice 3: uploads for code and documentation

1. Code repositories accept `origin: 'upload'`. Code ingestion reads uploaded files from the content store (decision 0010) with the same exclusions, `.gitignore` rules found in the upload, chunking, and limits as linked folders.
2. Upload flow (both kinds):
   - `POST /projects/:id/sources` `{ kind, origin: 'upload', name }` creates an uploaded source.
   - Files go in batches to `POST /sources/:id/files` (multipart, a `path` before each `file`, as today). `?complete=true` on the last batch starts one index job, so a large folder is indexed once.
   - The same path with new content replaces the file; identical content is `unchanged`. `DELETE /sources/:id/files/:fileId` removes one file and its index.
3. Web:
   - A drop zone and an "Upload files" or "Upload folder" button (system file dialog, `webkitdirectory` for folders, and dropped folders read through `DataTransferItem.webkitGetAsEntry`). The user picks Code or Documentation first.
   - Before sending, the browser skips `.git`, `node_modules`, build output folders, and files over the size limit, and shows what it skipped. The server applies its own rules again.
   - Progress per batch, then the job status and skip reasons.
4. Re-embedding: an embedding identity or `CHUNKING_VERSION` change re-indexes uploaded sources from their stored originals, without the user dropping them again.

## Slice 4: MCP over projects, working with Claude

1. Contracts: `RetrieveScopesResponse` lists public projects, each with its sources (id, name, kind). `RetrieveRequest` takes `query`, optional `projectId`, and optional `sourceIds` inside that project. `RetrieveResponse` drops `excludedSourceCount`.
2. API: a private project, or a source of one, named directly gives `403` with the fixed message. No scope searches every public project.
3. MCP tools: `list_scopes` shows public projects and their sources; `search(query, project?, sources?)` resolves names inside the chosen project. Evidence blocks add the project name and the source kind, so the agent can tell code from documentation.
4. README "Use from coding agents": a walkthrough for the Docker stack: set `EXTERNAL_DISCLOSURE_ENABLED=true`, create a project, add folders, make it public, build the MCP server, register it with `claude mcp add`, and ask a question. Include the development variant and the `.mcp.json` example.

## Tests

- **Schema and migration:** CHECK on the project mode; `sources.project_id` required; migration cases for a source in no project, one project, and several projects, and for mixed source modes.
- **Project privacy:** typed name required for `shareable`; `local` needs none; other DTOs reject a mode; the log holds ids and modes, never names.
- **Scope:** chat and search reject sources outside the project; a conversation rejects a second project with `409`.
- **Folder browser:** roots carry no absolute paths; symlink escapes, hidden and secret folders, and paths outside a root are refused with a fixed message; entry cap.
- **Re-index:** unchanged files are not re-embedded; a removed file is deleted and reported with its path in the job, never in logs; a missing folder fails without deleting; relink keeps unchanged vectors.
- **Uploads:** code upload is chunked like a linked folder; batches start one job; same path replaces; delete removes the index; identity change re-embeds from stored originals; skipped files are reported.
- **Web:** project CRUD and privacy dialog; folder browser navigation; drop zone with kind choice and client-side skips; re-index buttons; removed-files list; scope picker of projects.
- **Privacy regression:** a canary in a private project never appears in retrieval responses, MCP output, or logs, including after a project is switched back to private; a canary file path in a re-index report never appears in logs.
- **MCP:** scopes list only public projects; source names resolve inside the project; private names are not listed.
- **Manual smoke test:** with the Docker stack, add a repository and its documentation by picking folders, upload a document, make the project public, and ask Claude Code a question that cites `path:lines` from code and from documentation.

## Definition of Done

- Decision 0019 accepted; decisions 0009 and 0017, the project context, the copilot instructions, and the README describe the project model.
- With default settings nothing leaves the machine: every project is private, the external routes answer `404`, and the MCP server reports that sharing is disabled.
- No path is typed in the default flows: folders come from the folder browser, files from the system dialog or drag and drop.
- Lint, test, and build pass for every touched project. The manual smoke test passes.

## Out of scope

- Moving a source to another project, and sources shared between projects.
- Hosted models and the model picker (see Next stages).
- Watching folders for changes, scheduled re-index, and git-based change detection.
- Cloning from a git remote or any other network fetch of sources.
- Multi-user accounts, authorization, and deployment beyond this machine.

## Next stages

Planned after Stage 21, each with its own stage document and, where noted, a decision.

### Stage 22: session privacy rule

- A chat session (conversation) records its privacy: `public` while it has only used public projects, `private` once it used a private one. The value only ever moves from public to private.
- Switching projects inside a session:
  - private to public is refused, with "start a new chat";
  - public to private is allowed and makes the session private;
  - after that, only private projects are allowed (public, private, private is allowed; public, private, public stops at the second switch).
- Enforced on the server for every turn; the web shows the session's privacy and explains a refused switch.
- Replaces Slice 1's rule that a conversation keeps one project.

### Stage 23: model catalog and per-session model choice

- A catalog of chat models with their locality (`local` or `hosted`), filled from configuration and the local runtime's installed models.
- The user picks a model when starting a session. A private session may only use local models; a public session may use any. A session that becomes private must switch to a local model before its next turn.
- Only local models in this stage; the hosted category exists but is empty.

### Stage 24: hosted models (needs a decision)

- The first hosted provider behind the chat port, used only by public sessions.
- Changes decisions 0005 and 0017 and the non-negotiable rules: a second egress path for the provider's HTTPS origin, API keys in local secret storage, the `hosted_inference` disclosure destination in `DisclosurePolicyService`, and tests proving private content and history never reach it.

### Stage 25: Heart of Gold theme and character voices

- A switchable UI naming theme: the product becomes Heart of Gold, the chat Marvin, the software factory Eddie, private projects Earth, and public projects Galaxy. Presentation only; the API, schema, and env names stay.
- Optional voices: the chat as Marvin and the factory as Eddie, each behind a toggle, without changing facts, citations, or abstention.
- See [stage-25.md](stage-25.md).

### Later

- **Private projects over MCP (opt-in):** a second MCP registration with its own token that the user declares local-only (for an agent running a local model). The server trusts the declaration and cannot verify it; the README must say so.
- **Folder watching or scheduled re-index** for linked folders, and a "changes since last index" badge for repositories.
- **Git-based change detection** using `last_indexed_commit` to find changed files without hashing every file.
- **Moving sources between projects**, with the privacy consequences of moving from public to private and back.
