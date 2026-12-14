# Improvement 014: MCP `grep` for exhaustive exact and regex search

- **Status:** Done (with 012)
- **Severity:** High
- **Area:** `apps/mcp/src/tools`, `apps/api/src/app/modules/retrieval`, `libs/shared/contracts/src/lib/retrieve.ts`
- **Target stage:** Any (with 012 and 013)

## Problem

Planning asks "what is everything", and ranked search cannot answer it: all callers of a function, every place a constant appears, whether a key exists in each locale file. The agent falls back to local `grep`, which defeats the MCP, or trusts a partial list and misses items.

## Fix

- `POST /retrieve/grep` and the MCP tool `grep(pattern, mode: exact | word | regex, caseSensitive?, pathGlob?, project?, sources?)` match lines of code chunks in SQL, inside the disclosure scope. Code repositories only: document chunks have no line positions.
- Every hit is returned as `path:line` with the matching line (cut to 300 characters), deduplicated across overlapping chunks, with `totalHits`, `fileCount`, and a count per file. At most 500 hits and 200 files are listed; `truncated` says when hits were cut.
- With `pathGlob`, `files` lists every indexed file the glob matches, with 0 hits where the pattern is missing, so "which locale lacks this key" is one call.
- An empty result is reliable for indexed files: the response gives `searchedFiles`, `skippedPaths`, and `failedFiles`.
- Regex input is a PostgreSQL pattern of at most 200 characters on one line, bound as a parameter, under a statement timeout of at most 10 seconds. An invalid or too slow pattern gives `400` with a fixed message that does not repeat it.
- The pattern and the matching lines are never logged; counts and timings only.

This also covers "find all callers" ([015](015-mcp-definitions-and-references.md)) and "which locale lacks this key" ([016](016-mcp-non-code-files.md)) without special tools. See [decision 0018](../../decisions/0018-mcp-retrieval-server.md).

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
