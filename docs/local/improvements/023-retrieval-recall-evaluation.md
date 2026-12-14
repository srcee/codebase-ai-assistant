# Improvement 023: Retrieval recall evaluation for planning tasks

- **Status:** Open
- **Severity:** Medium
- **Area:** `apps/api/src/testing/evaluation`, `libs/server/testing/eval`
- **Target stage:** Any (before or with 012 to 014)

## Problem

One with-and-without-MCP comparison is a hint, not proof. Nothing measures whether a change to retrieval or to the MCP tools makes planning tasks find more of what a change touches.

## Proposed fix

- Cases are a task description plus a gold list of files from a known change, run against a synthetic fixture repository committed under `libs/server/testing/eval`.
- The report states recall (gold files found within N tool calls) and the number of tool calls used.
- Run it for each of 012 to 021 as they ship, next to the retrieval and chat evaluations.
- Manual comparisons on real repositories stay outside the suite, because their content must not be committed.

## Tests

- A spec checks that every gold file exists in the corpus.
- The report writer is covered by a unit test.

## Related

- [012-mcp-partial-results.md](012-mcp-partial-results.md)
- [011-chat-evaluation-report.md](011-chat-evaluation-report.md)
