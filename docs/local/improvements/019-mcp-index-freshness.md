# Improvement 019: Index freshness in MCP results

- **Status:** Open
- **Severity:** Low
- **Area:** `apps/api/src/app/modules/indexing`, `apps/api/src/app/modules/retrieval`, `libs/server/database/src/lib/schema/sources`
- **Target stage:** Any

## Problem

An agent has to take "the index is up to date" on trust. It cannot compare the index with its local checkout.

## Proposed fix

- Every result and every `list_scopes` source carries `lastIndexedAt`, the finish time of its latest successful index job.
- For folder sources whose `.git` is a real directory, read `HEAD`, the ref it names, and `packed-refs` as plain files at index time and store the commit in `sources.last_indexed_commit` (exists, unused today). No git process runs. Uploads have no commit.
- Uncommitted edits are not visible in a commit id, so `lastIndexedAt` stays the main signal.

## Tests

- A detached `HEAD`, a branch ref, and a packed ref each resolve to the right commit; a missing or unreadable `.git` leaves it empty.
- A linked `.git` or `.git/HEAD` is never followed.
- Result and scope payloads carry the timestamp; the commit id is the only git data stored.

## Related

- [Decision 0018](../../decisions/0018-mcp-retrieval-server.md)
- [021-mcp-similar-changes.md](021-mcp-similar-changes.md)
