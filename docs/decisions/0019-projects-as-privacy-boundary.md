# 0019: Projects as the privacy boundary

Status: proposed

## Context

Decision 0017 puts the privacy mode on sources, because a source can belong to several projects (decision 0009). People think in projects: "this product is public, that client work is private". A source in two projects with different modes has no defined answer, and a per-source mode makes a project's privacy a derived, partial value that every consumer has to explain.

Sources also come in two kinds of location. A linked folder (a repository or a documentation folder on disk) changes every day and is re-read on demand. Uploaded files have no location the app can re-read; the browser never reveals where a picked or dropped file lives.

Later stages add a model choice per chat session, including hosted models, and let MCP clients run with local models. Both need one clear privacy boundary.

## Decision

- **Everything belongs to a project.** A project groups sources: code repositories and documentation (decision 0009 kinds). Every source belongs to exactly one project. Deleting a project deletes its sources and their indexes. Code and documentation stay separate sources, so an answer can show whether evidence came from the implementation or from what is documented.
- **The project carries the privacy mode.** `projects.privacy_mode` is `local` (Private, default) or `shareable` (Public), with a CHECK constraint and `privacy_mode_changed_at`. Its sources, chunks, citations, and everything derived from them inherit it. `sources.privacy_mode` and `project_sources` are removed; `sources.project_id` is required.
- **Changing the mode.** Only `PUT /projects/:id/privacy-mode` with `{ mode, confirmName }` changes it. `confirmName` must equal the project name for a change to `shareable`. Creating a project, adding sources, uploads, and re-indexing never accept a mode. A change to `local` is immediate, and content already disclosed cannot be recalled.
- **Disclosure policy works on projects.** `DisclosurePolicyService` answers which projects, and therefore which sources, may go to a destination. `EXTERNAL_DISCLOSURE_ENABLED` stays the master switch, off by default. Callers still pass the resulting source ids to retrieval as the SQL scope.
- **Two kinds of source location.**
  - _Linked_: the app stores the folder's location under an allowed root. The user picks it in an in-app folder browser, which lists folders under the allowed roots and never asks for a typed path. Re-indexing re-reads the folder; unchanged files cost nothing. A file that is no longer there is treated as deleted: its index is removed and the re-index report lists it. If the whole folder is missing, the job fails and nothing is removed; the user can point the source at the new location.
  - _Uploaded_: files picked with the system file dialog or dropped on the page, including whole folders, for code and documentation. The originals are kept in the local content store. They cannot be re-read from where they came from: dropping a file again at the same path replaces it, and deleting removes it. After an embedding or chunking change the app re-embeds them from the stored copies.
- **Missing-file reports are data, not logs.** The paths of removed files are stored with the index job and shown in the UI. Logs keep carrying ids and counts only.
- **External clients see public projects.** The retrieval routes and the MCP server (decision 0018) list and search `shareable` projects only. An MCP server cannot verify which model sits behind its client: the client reports a self-chosen name, and the same client can switch between a hosted and a local model. So every MCP client counts as external. Access to private projects, if added, is a separate opt-in per client registration that the user declares and the server cannot check.
- **Terms.** _Local models_ run on this machine through the local runtime (Ollama). _Hosted models_ run on a provider's servers behind an API (also called cloud or third-party models). Only local models exist in this decision.

## Alternatives

- **Keep the mode on sources.** Works for sources shared between projects, but a project's privacy stays a derived, partial value, and mixed projects need "n of m excluded" everywhere.
- **One project per source.** No sharing problem, but loses asking across code and its documentation at once.
- **Copy every folder into the app.** One storage model, but repositories change daily and would need to be picked again for every re-index.
- **Read the location from the browser's picker.** Browsers do not expose a picked folder's path. The File System Access API can remember a folder handle in Chromium browsers only, and only the browser could re-read it.

## Consequences

- Decision 0017's per-source mode, `PUT /sources/:id/privacy-mode`, and project effective-mode counts are replaced. Its master switch, central policy, typed confirmation, and "embeddings stay local" rules stay.
- Decision 0009's many-to-many `project_sources` is replaced by `sources.project_id`. Chat, search, and retrieval scope by project; source ids narrow the scope within one project.
- The migration gives every source exactly one project and every project a mode. A project is `shareable` only if all its sources were.
- The MCP scopes list projects instead of sources and drops excluded counts, because a project is either public or not.
- Chat sessions, model choice, and hosted models build on the project mode in later stages (`docs/stage-21.md`, Next stages).
