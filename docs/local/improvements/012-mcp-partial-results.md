# Improvement 012: Mark MCP search results as partial

- **Status:** Done (with 014)
- **Severity:** High
- **Area:** `apps/mcp/src/tools/search.ts`, `apps/mcp/src/formatters`, `apps/api/src/app/modules/retrieval`, `libs/shared/contracts/src/lib/retrieve.ts`
- **Target stage:** Any (first slice of the MCP planning work: 012, 013, 014)

## Problem

A planning task run once with and once without the MCP produced a more complete plan without it. Everything the MCP returned was correct; the agent took partial results for the full picture and stopped exploring.

`search` fuses up to 40 vector and 40 lexical candidates with RRF, then keeps at most `RETRIEVAL_MAX_CHUNKS` (8) chunks within `RETRIEVAL_MAX_CONTEXT_CHARS` (12000). The response gives no total and no sign that anything was cut, so an agent cannot tell "nothing else exists" from "nothing else ranked".

A `totalMatches` cannot be offered for semantic search: vector search always returns the nearest neighbours, so any total would be invented. Exact totals belong to [014](014-mcp-grep.md).

## Fix

- `RetrieveResponse` gains `candidateCount` (fused candidates before the budget) and `truncated`; `results.length` is the number returned.
- The formatted text ends with "Showing 8 of 37 ranked candidates. This is a ranked list, not every match; use grep ..." when `truncated`. The `search` tool description says the same.
- An optional `limit` (1 to 30, default `RETRIEVAL_MAX_CHUNKS`) on the external retrieval route only. The character budget grows with the limit up to a fixed cap. Chat keeps its own budget.
- Counts only in logs, as today.

See [decision 0018](../../decisions/0018-mcp-retrieval-server.md).

## Tests

- `RetrievalService`: `candidateCount` and `truncated` for a result set cut by `maxChunks` and one cut by `maxContextChars`; no cut gives `truncated: false`.
- `limit` above the maximum is rejected by the DTO; the default is unchanged without it.
- Formatter: the partial-results line appears only when truncated.

## Related

- [013-mcp-read-and-outline.md](013-mcp-read-and-outline.md)
- [014-mcp-grep.md](014-mcp-grep.md)
- [Decision 0008](../../decisions/0008-hybrid-retrieval.md)
- [Decision 0018](../../decisions/0018-mcp-retrieval-server.md)
