# Improvement 015: MCP `find_definition` and `find_references`

- **Status:** Open
- **Severity:** Medium
- **Area:** `apps/mcp/src/tools`, `apps/api/src/app/modules/retrieval`
- **Target stage:** After 014

## Problem

Finding every caller of a type or function across backend, frontend and shared code needed local `grep`. Search ranks by relevance and returns eight chunks.

## Proposed fix

- `find_definition(symbol)`: matches the chunk `title` for TS/JS files; other languages fall back to [014](014-mcp-grep.md).
- `find_references(symbol)`: `grep` in `word` mode, grouped by file, definition sites removed, with counts.

References are textual, not type-aware. A reference graph needs the TypeScript language service over a whole project; that is heavy, TS-only, and close to running project tooling, so it stays out of scope.

## Tests

- A symbol defined in one file and used in two others returns the definition and both references; a similarly named symbol is not matched in `word` mode.
- A symbol with no definition answers with references only, and the reverse.

## Related

- [014-mcp-grep.md](014-mcp-grep.md)
