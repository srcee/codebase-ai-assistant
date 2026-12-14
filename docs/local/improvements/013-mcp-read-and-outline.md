# Improvement 013: MCP `read` and `outline` tools

- **Status:** Open
- **Severity:** High
- **Area:** `apps/mcp/src/tools`, `apps/api/src/app/modules/retrieval`, `libs/shared/contracts/src/lib/retrieve.ts`
- **Target stage:** Any (with 012 and 014)

## Problem

A chunk hides its neighbours. In the planning comparison the definition that needed changing (`DOMAIN_PERMISSIONS`) sat in the same file as the chunk that was returned, and nothing hinted at it. The agent has to read whole files locally to see what surrounds a snippet.

The index does not store whole files, but chunks cover every non-blank line with `startLine` and `endLine`, so a file can be rebuilt from them.

## Proposed fix

- `read(project, source, path, startLine?, endLine?)` rebuilds the text from the file's current chunks: order by `startLine`, merge overlaps, fill gaps with blank lines. At most about 400 lines per call, returned with line numbers.
- `outline(project, source, path)` returns chunk titles with line ranges. TS/JS files have symbol names; other languages return line windows without names.
- `search` results gain `chunkId` and an option that adds the chunks directly before and after a hit.
- Document collections are read by their `section` or `page` locator, not by lines.

Serving from chunks, not from disk, keeps answers consistent with the index, works for uploads, never opens a file outside the index, and reuses the SQL source scope and `DisclosurePolicyService`. Files the index skipped (git-ignored, excluded, binary) cannot be read, by design.

## Tests

- Rebuilding a file from its chunks reproduces the source for TS, line-chunked and CRLF files (reuse the sample repository and `assertChunksCoverSource`).
- A path in a `local` project or another project's source answers like a missing one; the scope is enforced in SQL.
- A range outside the file and a range over the cap are handled with a fixed message.

## Related

- [012-mcp-partial-results.md](012-mcp-partial-results.md)
- [014-mcp-grep.md](014-mcp-grep.md)
- [Decision 0004](../../decisions/0004-ingestion-discovery-and-chunking.md)
- [Decision 0017](../../decisions/0017-source-privacy-and-disclosure-policy.md)
