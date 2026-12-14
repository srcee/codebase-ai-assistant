# Improvement 017: File path terms in lexical search

- **Status:** Open
- **Severity:** Medium
- **Area:** `apps/api/src/app/modules/ingestion` (search terms), `libs/server/database` (`search_terms`)
- **Target stage:** Any

## Problem

A shared component such as `gps-field-tooltip` was not found by a "tooltip" query: the concept search did not surface it, and its class body may never repeat the word that its path carries.

## Proposed fix

Add the file's path segments, split on `/`, `-`, `_`, `.` and camelCase, to each chunk's `search_terms`, within the existing 2000-character cap. A query for "tooltip" then matches `gps-field-tooltip/gps-field-tooltip.component.ts`. This bumps `CHUNKING_VERSION`.

Generated one-line summaries per component would need local model calls for every file at index time and would mix model text with quoted evidence, so they are not planned. Path terms plus [013](013-mcp-read-and-outline.md) outlines cover most of the need.

## Tests

- Search terms of a chunk include the split path words; the cap is still respected.
- Lexical retrieval finds a file by a word that only its path contains.
- The `CHUNKING_VERSION` bump re-indexes an unchanged file.

## Related

- [013-mcp-read-and-outline.md](013-mcp-read-and-outline.md)
- [Decision 0008](../../decisions/0008-hybrid-retrieval.md)
