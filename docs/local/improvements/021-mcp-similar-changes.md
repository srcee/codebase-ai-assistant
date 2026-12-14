# Improvement 021: Similar past changes and co-changed files

- **Status:** Open
- **Severity:** High value, large
- **Area:** `apps/api/src/app/modules/indexing` (new history reader), `libs/server/database`, `apps/mcp/src/tools`
- **Target stage:** Its own stage and decision record

## Problem

Planning a change mostly means finding every place a similar change touched before. Concept search does not answer that. In the planning comparison, a past permission change touched role management, shared permission types, i18n and an ADR, and was a ready-made checklist for the new one that nothing surfaced.

Git history is not read today.

## Proposed fix

- At index time, walk the commit history of folder sources with a real `.git` directory and store per commit: id, date, subject, and changed paths. No diffs, no author names or emails.
- `similar_change(description)`: embed commit subjects locally, search them, and return commits with the files they changed.
- `co_changed_files(path)`: files that most often change in the same commits as `path`.

Constraints to settle in the decision record:

- Reading history needs the `git` CLI or a pure-JS object reader. Running `git` in an untrusted repository can execute commands from `.git/config` (for example `core.fsmonitor`, `core.sshCommand`), which conflicts with "do not execute repository code". A pure-JS reader (new dependency) avoids that.
- Commit subjects are a new data class and follow the project's privacy mode like chunks.
- Uploads and shallow clones have no usable history.
- A cap on commits, and handling of merges and renames, need measuring on a large repository.

Until then, [014](014-mcp-grep.md) with an identifier from the earlier change gives most of the same checklist.

## Tests

- History reader against a synthetic repository built at test time: ordering, merges, renames, packed objects.
- Nothing from `.git` is executed; a hostile `.git/config` has no effect.
- Local projects never expose commits; the canary never reaches logs.

## Related

- [019-mcp-index-freshness.md](019-mcp-index-freshness.md)
- [014-mcp-grep.md](014-mcp-grep.md)
- [Decision 0017](../../decisions/0017-source-privacy-and-disclosure-policy.md)
