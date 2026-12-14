# Improvement 014: MCP `grep` for exhaustive exact and regex search

- **Status:** Open
- **Severity:** High
- **Area:** `apps/mcp/src/tools`, `apps/api/src/app/modules/retrieval`, `libs/shared/contracts/src/lib/retrieve.ts`
- **Target stage:** Any (with 012 and 013)

## Problem

Planning asks "what is everything", and ranked search cannot answer it: all callers of a function, every place a constant appears, whether a key exists in each locale file. The agent falls back to local `grep`, which defeats the MCP, or trusts a partial list and misses items.

## Proposed fix

- `grep(query, mode: "exact" | "word" | "regex", project, sources?, pathGlob?, caseSensitive?)` scans chunk `content` in SQL (`ILIKE`, `~`, `~*`) inside the disclosure scope.
- Every hit is returned as `path:line` with the matching line, deduplicated across overlapping chunks, with `totalHits`, `fileCount`, and a count per file. A hard cap (for example 500 hits) sets `truncated: true`.
- An empty result is reliable for indexed files. The response states how many files in scope were skipped or failed at indexing, so "not found" is never over-claimed.
- Regex input has a length cap and runs under a per-statement `statement_timeout`; failures map to one fixed message that does not echo the pattern.
- The pattern and the matching lines are never logged; counts and timings only.

This also covers "find all callers" ([015](015-mcp-definitions-and-references.md)) and "which locale lacks this key" ([016](016-mcp-non-code-files.md)) without special tools.

## Tests

- Exact, word and regex modes against the sample repository, including a hit that spans two overlapping chunks (counted once).
- `totalHits`, `fileCount` and `truncated` at the cap; empty result with skipped-file counts.
- A pathological regex is cut off by the timeout and answers with the fixed message.
- Local sources and sources outside the requested project are never searched; the canary secret never reaches logs.

## Related

- [012-mcp-partial-results.md](012-mcp-partial-results.md)
- [013-mcp-read-and-outline.md](013-mcp-read-and-outline.md)
- [Decision 0003](../../decisions/0003-test-data-factories.md)
- [Decision 0018](../../decisions/0018-mcp-retrieval-server.md)
