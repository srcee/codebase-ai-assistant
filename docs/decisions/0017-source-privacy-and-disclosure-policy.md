# 0017: Source privacy and disclosure policy

Status: accepted. Decision 0019 moves the privacy mode from sources to projects; the master switch, central policy, typed confirmation, and local embeddings stay.

## Context

V1 keeps everything local: no content from any source may leave the machine (project context, section 11). The roadmap plans to allow hosted models for content that is not private, and to let external agents such as Claude Code search the index through MCP (decision 0018). The roadmap names the preconditions:

- per-source privacy classification;
- one central check that every disclosure goes through;
- opt-in consent;
- tests proving that private content and mixed contexts cannot leave.

It also says a browser-supplied "public" flag alone is not sufficient authorization.

Content can leave the machine in two ways, and both ask the same question:

- **Pushed:** the API sends a prompt to a hosted model (future hosted chat).
- **Pulled:** an external client fetches evidence from the API and hands it to its own model, which may be hosted (MCP, decision 0018).

`sources.privacy_mode` already exists, defaults to `'local'`, and its CHECK allows only `'local'`. It is not exposed in responses.

## Decision

- **Two modes per source.** `privacy_mode` is `local` (default) or `shareable`, enforced by the existing CHECK constraint, extended. `local` content never leaves the machine. `shareable` content may be disclosed to an external destination when disclosure is enabled. The UI may label them Private and Public. The stored values say what they mean: shareable means "may go to a destination you enabled", not "open source".
- **Sources carry the mode, projects derive it.** A source can belong to several projects (decision 0009), so the mode cannot live on a project. A project's effective mode is `shareable` only when every source in it is `shareable`. It is computed for each request and never stored.
- **Derived content inherits the mode of its sources.** This covers chunks, image descriptions, citations, and anything a model writes from them. A conversation whose scope ever included a `local` source stays local for good (relevant once hosted chat exists).
- **Embeddings stay local for every source.** One embedding model and one vector space keep mixed-source projects searchable in one ranked list (decision 0009). Vectors are never disclosed.
- **Master switch, off by default.** `EXTERNAL_DISCLOSURE_ENABLED` (default `false`) must be `true` before anything can be disclosed, whatever the source modes are. With it off, the product behaves exactly as V1. An administrator can keep a machine local-only regardless of what is clicked in the UI.
- **One central check.** `DisclosurePolicyService` (privacy module) is the only code that decides disclosure. Given a destination and a set of source ids, it returns the subset that may be disclosed and the number excluded. When the master switch is off, the subset is empty. Callers pass the result to retrieval as the SQL scope, so `local` chunks are never even read for an external destination. Destinations are a closed list (`external_client` now, `hosted_inference` later), so a new one cannot be added without touching the policy and its tests.
- **Mixed scopes are filtered, not refused.** An external request for a project with `local` sources searches only its `shareable` sources and reports how many were excluded, so the consumer knows its view is partial. Hosted chat will choose for itself, and its decision must record the choice: answer with the local model, or refuse.
- **Changing to shareable is deliberate.**
  - The mode changes only through `PUT /sources/:id/privacy-mode` with `{ mode, confirmName }`. `confirmName` must equal the source name for a change to `shareable`.
  - Registration, update, sync, and upload never accept a mode. New sources are always `local`.
  - `privacy_mode_changed_at` records the last change. The log records source id, old mode, and new mode.
- **Changing back to local is immediate and does not need confirmation.** The next request already excludes the source. Content disclosed earlier cannot be recalled, and the UI says so.
- **Existing protections still apply.** Secret-file exclusions, secret-looking content filters, `.gitignore` rules, and the path policy apply to `shareable` sources as before.
- **The API's own egress does not change.** This decision lets data out only through inbound routes that an external client calls. `EgressHttpClient` and `INFERENCE_PROVIDER=local` stay loopback-only until a hosted inference decision changes them, and that decision must use `DisclosurePolicyService`.

## Alternatives

- **Allowlist of ids in `.env`.** Server-side and simple, but users must copy UUIDs, the setting is invisible in the UI, and hosted chat would need a second mechanism later.
- **Mode on projects.** Matches how users think, but a source in two projects with different modes has no defined answer.
- **Refuse mixed scopes.** Stricter, but makes mixed projects unusable from agents. Filtering is equally safe, because `local` chunks are never read.
- **Hosted embeddings for shareable sources.** Faster indexing on weak machines, but it splits the vector space and makes mixed projects impossible to rank together.

## Consequences

- Section 11 of the project context and `.github/copilot-instructions.md` change from "never" to "never for `local` sources; `shareable` sources only through `DisclosurePolicyService`, and only with `EXTERNAL_DISCLOSURE_ENABLED`".
- Every new route or feature that can expose content to something other than the local web UI must go through the policy. Privacy tests cover each destination.
- The mode must be visible wherever sources are shown, so users always know what may leave.
- Re-indexing, sync, and deletion do not change the mode. Deleting a source deletes its mode with it.
