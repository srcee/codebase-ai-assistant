# Improvement 018: Search filters and per-source excludes

- **Status:** Open
- **Severity:** Low
- **Area:** `apps/mcp/src/tools/search.ts`, `apps/api/src/app/modules/retrieval`, `apps/api/src/app/modules/ingestion`, `libs/server/database/src/lib/schema/sources`
- **Target stage:** Any

## Problem

- Committed noise takes result slots, for example benchmark JSON in `perf-results/`. Built-in exclusions cover `dist/`, `build/`, `coverage/` and lockfiles, but a project-specific folder needs a rule that belongs to its source.
- Search cannot be narrowed by path, language, or test files.

## Proposed fix

- `search` gains `pathGlob`, `language` and `includeTests` (default true). Filters apply inside the vector and lexical SQL, before the candidate limit, so a filter never empties a result set that had matches.
- Per-source exclude patterns (gitignore syntax) stored on the source, applied on top of `INGEST_EXCLUDE_PATTERNS` and git ignore rules. Needs a schema change with a generated migration, an API field, and an edit in the web UI. Changing them re-indexes the source.

## Tests

- Each filter narrows results in SQL; a combined filter returns the intersection.
- A per-source pattern skips files as `custom-exclusion` and removes their existing chunks on the next index.
- Patterns of one source never apply to another.

## Related

- [Decision 0004](../../decisions/0004-ingestion-discovery-and-chunking.md)
- [014-mcp-grep.md](014-mcp-grep.md)
