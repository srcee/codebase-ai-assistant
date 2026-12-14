# MCP retrieval improvements

Backlog for making the MCP server (decision 0018) good enough for planning work: an agent should be able to find every place a change touches without falling back to local grep. Each item lists the approach, what it builds on, and its limits. Items are picked into a `docs/stage-N.md` slice when work starts.

## How the server works today

- Two tools: `search` and `list_scopes`.
- `search` runs hybrid retrieval (decision 0008): up to 40 vector and 40 lexical candidates, fused with RRF, then cut to `RETRIEVAL_MAX_CHUNKS=8` chunks and `RETRIEVAL_MAX_CONTEXT_CHARS=12000`. The response has no scores, no totals, and no sign that it was cut.
- TS/JS files are chunked per top-level symbol (chunk `title` is the symbol name). Every other language, including JSON and Markdown in code repositories, is chunked in line windows with no title.
- Full files are not stored. Chunks cover every non-blank line with known `startLine`/`endLine`, so a file's text can be rebuilt from its chunks.
- Git is not read. `sources.last_indexed_commit` exists but is never set.
- `list_scopes` returns project and source ids, names, and kinds only.

## Root cause of planning misses

A search answers "what ranks best", but planning asks "what is everything". With 8 chunks per call and no truncation signal, the agent cannot tell "nothing else exists" from "nothing else ranked". Items 1 to 3 fix that; the rest raise ranking quality.

## Items

### 1. Mark results as partial (quick win)

- Add `truncated`, `candidateCount` (fused candidates before the budget), and `returned` to `RetrieveResponse`.
- The formatted text ends with "Showing 8 of 37 candidates. Ranked results, not an exhaustive list; use `grep` for completeness."
- The `search` tool description says the same.
- Add an optional `limit` (1 to 30, default 8) to the MCP route only; chat keeps its own budget.

A `totalMatches` for semantic search does not exist: vector search always returns nearest neighbours, so "23 matches" would be invented. The real totals come from item 3.

### 2. `read` and `outline` (high)

- `read(project, source, path, startLine?, endLine?)` rebuilds the text from the file's current chunks: order by `startLine`, merge overlaps, fill gaps with blank lines. Capped (for example 400 lines per call) and line-numbered.
- `outline(project, source, path)` returns chunk titles with line ranges. Useful for TS/JS; other languages return line windows without names.
- `search` results gain `chunkId` and a `neighbours` option that adds the chunks directly before and after.

Serving from chunks, not disk, keeps the answer consistent with the index, works for uploads, never opens a file outside the index, and reuses the existing SQL scope check. Files the index skipped (git-ignored, excluded, binary) cannot be read, by design. Document collections are read by `section` or `page` locator, not lines.

### 3. `grep`: exhaustive exact and regex search (high)

- `grep(query, mode: "exact" | "word" | "regex", project, sources?, pathGlob?, caseSensitive?)` scans chunk `content` in SQL (`ILIKE`, `~`, `~*`) inside the disclosure scope.
- Returns every hit as `path:line` with the matching line, deduplicated across overlapping chunks, plus `totalHits`, `fileCount`, and per-file counts. Hard cap (for example 500 hits) with `truncated: true` when hit.
- An empty result is reliable for indexed files. The response states how many files in scope were skipped or failed at indexing, so "not found" is never over-claimed.
- Regex: pattern length cap, a per-statement `statement_timeout`, and errors mapped to a fixed message.

This also covers "find all callers" (item 4) and "which locale lacks this key" (item 5) without special tools.

### 4. Definitions and references (medium)

- `find_definition(symbol)`: chunk `title` match for TS/JS, falling back to item 3 for other languages.
- `find_references(symbol)`: item 3 in `word` mode, grouped by file, definition sites removed.

References are textual, not type-aware. A real reference graph needs the TypeScript language service over the whole project; that stays out of scope (heavy, TS-only, and close to running project tooling).

### 5. Non-code files in code repositories (medium)

- JSON: a JSON-aware chunker that sets the chunk `title` to the key path (`repositoryScan.pages.findingsReport.priorityFilter`) so keys match lexically. Bumps `chunkingVersion` and re-indexes JSON files.
- Locale gaps: a `grep` for the key with a path glob such as `**/i18n/*.json` returns per-file counts; a file with zero hits is the missing locale. No i18n-specific tool.
- Markdown: `.md` and `.mdx` in code repositories are already indexed (line windows). Route them through the heading-aware text chunker (decision 0014) so each chunk carries its heading path as `title`.

The `reporting.md` guide was most likely indexed but ranked below the 8-chunk cut. Check its `source_files.status` before assuming it is missing.

### 6. Path terms in lexical search (medium)

Add the file's path segments, split on `/`, `-`, `_`, `.`, and camelCase, to `search_terms`. A query for "tooltip" then matches `gps-field-tooltip/gps-field-tooltip.component.ts` even when the class body never says "tooltip". Bumps `chunkingVersion`.

Generated one-line summaries per component (the feedback's item 6) would need local generation for every file at index time, which is slow and mixes model text with quoted evidence. Path terms plus `outline` cover most of the need; summaries are deferred.

### 7. Filters and per-source excludes (low)

- `search` gains `pathGlob`, `language`, and `includeTests` (default true). Filters apply inside the vector and lexical SQL, before the candidate limit, so they never empty a result set that had matches.
- Per-source exclude patterns stored on the source, on top of the global `INGEST_EXCLUDE_PATTERNS`. `dist/`, `build/`, `coverage/`, and lockfiles are already excluded; folders like `perf-results/` need a per-source rule.

### 8. Freshness (low)

- Every result and `list_scopes` entry carries the source's `lastIndexedAt` (latest completed index job).
- For folder sources with a `.git` directory, read `HEAD`, the ref file, and `packed-refs` as plain files at index time and store the commit in `last_indexed_commit`. No git process runs. Uploads have no commit. Uncommitted edits are not visible in the SHA, so `lastIndexedAt` stays the main signal.

### 9. Describe scopes (low)

- `list_scopes` returns the project `description` (already stored).
- Each source gets an optional `description` (new column, migration, edit in the web UI) plus computed facts: kind, file count, top languages, top-level folders.

Descriptions are user-written text disclosed for `shareable` projects only, the same rule as source names.

### 10. Similar past changes and co-changed files (high value, large)

- At index time, walk the commit history of folder sources with a `.git` directory and store per commit: SHA, date, subject, and changed paths. No diffs, no author names or emails.
- `similar_change(description)`: embed commit subjects locally and search them; return commits with their changed files.
- `co_changed_files(path)`: files that most often change in the same commits as `path`.

Constraints that make this a separate stage with its own decision record:

- Reading history needs either the `git` CLI or a pure-JS reader. Running `git` inside an untrusted repository can execute commands from `.git/config` (for example `core.fsmonitor`, `core.sshCommand`), which conflicts with "do not execute repository code". A pure-JS object reader (new dependency) avoids that.
- Commit messages are a new data class. They follow the project privacy mode like chunks do.
- Uploads and shallow clones have no usable history.
- Sizing (commit count cap, merge commits, renames) needs measurement on a large repository.

Until then, item 3 with a known identifier from the earlier change (for example `OT::VIEW`) gives most of the same checklist.

### 11. Index everything that is not git-ignored (done)

A code repository is indexed as git would commit it; see decision 0004. Ignore rules come from `.gitignore` files and `.git/info/exclude`. Code ingestion has no secret-filename list and no secret-content scan. YAML, TOML, INI, `.properties`, and XML have their own language ids, and every other text file (dotfiles, `.bru`, `CODEOWNERS`, `.txt`) is indexed as `text`. Built-in exclusions still drop noise such as lockfiles, OS files, images (including `.svg`), and build output. Document collections keep their secret checks.

Remaining: committed noise such as benchmark result folders needs the per-source excludes from item 7. Until then, use `INGEST_EXCLUDE_PATTERNS` or `.gitignore`.

## Not supported, by design

- Content of `local` projects, files skipped at indexing (git-ignored, excluded, binary, too large), and anything outside a registered source.
- Running repository code, build tools, or type checkers to answer queries.
- Hosted models for summaries or embeddings.

## Suggested order

1. Items 1, 2, and 3. Together they make results honest and close the "read around it" and "find all" gaps.
2. Items 5, 6, and 9. Better ranking for config, docs, and shared components.
3. Item 4, items 7 and 8.
4. Item 10 as its own stage and decision record.

## Measuring progress

Add a retrieval recall suite next to the chat evaluation (`apps/api/src/testing/evaluation`). Each case is a task description plus a gold list of files from a merged change, run against a synthetic fixture repository. Report recall (gold files found within N tool calls) and tool calls used. Run it for each item that ships. Manual with/without-MCP planning comparisons on real repositories stay outside the test suite because their content must not be committed.
