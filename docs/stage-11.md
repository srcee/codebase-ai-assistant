# Stage 11 — Tables: CSV and XLSX

**Goal:** Index tabular documents, such as permission matrices, so that a question about one role or one row finds the row together with its column headers.

**Status:** Done (PR #37). CSV, TSV, and XLSX parsing, entity-row chunks, the per-cell secret scan, and `legacy-format` skips for `.doc`/`.xls`/`.ppt`. The permission-matrix questions are in question set v2, scored in `libs/server/testing/eval/reports/documents-stage11.md`.

**Decision:** [0020 Spreadsheets and binary document parsers](decisions/0020-spreadsheets-and-binary-parsers.md)

**Notes:** `exceljs` was not used (unmaintained, filesystem dependencies); XLSX is read with `fflate` and `saxes`. A workbook over the cell cap is skipped whole instead of in part. The permission-matrix eval questions (task 5) are in question set v2: eight questions over two synthetic CSV matrices (`roles/warehouse-access.csv`, one row per role, and `roles/returns-desk.csv`, one row per task), asking what a role may do, which roles may do a task, and whether a role may do a task. Each expected location is one row of its table. Question set v1 is kept for the Stage 10 report, so the two reports are not compared question by question. With `bge-m3`, all three search modes reach Recall@10 of 100% on the category (`documents-stage11.md`). The corpus holds text files only, so the workbook and PDF parsers are covered by their specs and the sync spec, not by this evaluation.

**Prerequisites:** Stage 10.

## Tasks

1. Choose and pin libraries: a CSV parser and an XLSX reader (candidates `csv-parse`, `exceljs`). Check for network or telemetry behavior and record the choice in the stage notes.
2. Table chunker (shared with Markdown, HTML, DOCX, and PDF tables):
   - One chunk per row group within `CHUNK_MAX_CHARS`; every chunk repeats the header row.
   - Render rows as `Header: value` lines so the embedding sees the column meaning (for example `Role: Reviewer`, `Approve request: yes`).
   - Detect the header row (first non-empty row); merged or empty header cells get a positional name.
   - Wide tables: also emit one chunk per key column value when the first column looks like an entity (role, permission), so "what can the Reviewer do?" finds a single row.
   - `title` is `sheet > table`, locator `table_rows` with `rowStart`, `rowEnd`, and `columns`.
3. XLSX: one table per sheet (or per used range), formulas use cached values, hidden sheets are included and marked, cell count capped per sheet.
4. CSV: delimiter and encoding detection, quoted fields, size routing per decision 0011.
5. Eval: add permission-matrix questions (role to permission, permission to roles, "can role X do Y").

## Tests

- Header repeated in every chunk; row ranges in locators match the source.
- Role lookup question retrieves the right row in hybrid search.
- Malformed CSV and a corrupt XLSX fail that file only, with a reason code.
- Cell cap skips the rest of a sheet with a reason.

## Definition of Done

- A permission matrix in XLSX and CSV answers role and permission questions with row-level citations.
