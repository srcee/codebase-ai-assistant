# Improvement 020: Describe scopes in `list_scopes`

- **Status:** Open
- **Severity:** Low
- **Area:** `apps/mcp/src/tools/list-scopes.ts`, `apps/api/src/app/modules/retrieval`, `libs/server/database/src/lib/schema/sources`, `apps/web`
- **Target stage:** Any

## Problem

`list_scopes` returns ids, names and kinds only. In the planning comparison the agent never searched the documentation source because nothing said what it contained.

## Proposed fix

- `list_scopes` returns the project `description` (already stored).
- Each source gets an optional `description` (new column, generated migration, edit in the web UI) and computed facts: kind, file count, top languages, top-level folders.

Descriptions are user-written text and are disclosed only for `shareable` projects, as source names are today.

## Tests

- Scopes of a `local` project never appear; a shareable project shows descriptions and facts.
- A source without a description shows only the computed facts.
- The facts contain no file paths beyond top-level folder names.

## Related

- [Decision 0018](../../decisions/0018-mcp-retrieval-server.md)
- [Decision 0019](../../decisions/0019-projects-as-privacy-boundary.md)
