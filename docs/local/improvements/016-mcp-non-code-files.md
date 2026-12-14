# Improvement 016: JSON key paths and heading-aware Markdown in code repositories

- **Status:** Open
- **Severity:** Medium
- **Area:** `apps/api/src/app/modules/ingestion` (chunking, `CHUNKING_VERSION`)
- **Target stage:** Any

## Problem

JSON and Markdown in code repositories are chunked in plain line windows with no title, so a query for an i18n key such as `repositoryScan.pages.findingsReport.priorityFilter` or for a section of a user guide ranks poorly against code. In the planning comparison a locale file lacked a whole section and a user guide still documented a removed option; neither was found.

## Proposed fix

- JSON: a JSON-aware chunker that sets the chunk `title` to the key path, so keys match lexically.
- Markdown (`.md`, `.mdx`): reuse the heading-aware text chunker (decision 0014) so each chunk carries its heading path as `title`.
- Both bump `CHUNKING_VERSION`, so the files are re-chunked on the next index.
- Locale gaps need no special tool: [014](014-mcp-grep.md) with a path glob such as `**/i18n/*.json` returns counts per file, and a file with zero hits is the one missing the key.

Before changing anything for the guide that was not found, check its `source_files.status`: it was most likely indexed and ranked below the eight-chunk cut.

## Tests

- JSON: nested objects and arrays produce key-path titles; a file over the chunk size keeps them; invalid JSON falls back to line windows.
- Markdown: heading paths in titles; chunks still reproduce the source (`assertChunksCoverSource`).
- The `CHUNKING_VERSION` bump re-indexes an unchanged file.

## Related

- [014-mcp-grep.md](014-mcp-grep.md)
- [Decision 0004](../../decisions/0004-ingestion-discovery-and-chunking.md)
- [Decision 0014](../../decisions/0014-text-document-chunking.md)
