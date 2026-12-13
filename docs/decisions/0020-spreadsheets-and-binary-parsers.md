# 0020: Spreadsheets and binary document parsers

Status: accepted (Stage 11)

## Context

Stage 11 indexes CSV and Excel files, the first formats that are not plain text, and later stages add PDF, DOCX, ODF, and PowerPoint. Decision 0014 covers text documents and the table chunker; this record covers what changes when a parser reads a container instead of text, and the libraries chosen for tables.

## Decision

- **Parser contract.** `parseDocument` is async and picks a parser per `DocumentFormatId`. Text parsers keep the 0014 prelude (NUL and binary-signature sniff, decode, secret scan of the whole text). Binary parsers check their own container and return chunks; the secret scan then runs over the chunks. A parser that throws fails the file as `parse_failed`, never with its message (decision 0011).
- **Per-cell secret scan.** Table rows are rendered as `Header: value`, so the line-anchored secret patterns (`API_TOKEN=…`) would miss a value in a cell. Table chunks are scanned a second time with the `Header: ` prefixes removed, for every format, Markdown tables included.
- **Caps travel with the request.** `ParseRequest.caps` carries `XLSX_MAX_CELLS` and `ARCHIVE_MAX_UNCOMPRESSED_BYTES`, because workers cannot read config. A file over a cap is skipped whole (`too-many-cells`, `archive-too-large`), not indexed in part, so a sync never reports a file as indexed when rows are missing.
- **Libraries**, pinned, no network or filesystem code:
  - `csv-parse` 7 (MIT, no dependencies), sync API, with `relax_column_count` and `relax_quotes` so a ragged export still indexes. Delimiter detection is our own (`detect-delimiter.ts`). Invalid UTF-8 falls back to Windows-1252.
  - XLSX is read with `fflate` 0.8 (MIT, no dependencies; only `unzipSync` is used, never its worker-based API) and `saxes` 6 (ISC; no DTD loading, unknown entities fail the parse). `exceljs`, the stage plan's candidate, was rejected: unreleased since 2023, and it pulls in `tmp`, `archiver`, and `unzipper`, which touch the filesystem that parse workers must not use. The reader takes cached formula values, the shared string table (phonetic runs dropped), the 1900 and 1904 date systems, and date number formats from `styles.xml`.
  - `read-zip-entries.ts` inflates only the parts a parser asks for, caps the declared uncompressed size and the entry count, and is shared with the later zip-based formats. Ratio checks and other zip-bomb hardening stay in Stage 19.
- **Entity rows.** When the first column of a CSV or workbook table names one entity per row (at least 3 columns and 2 rows, values present, unique, short, not numbers or dates), each row also gets a chunk titled `<table title> > <name>`, unless the row already has a chunk to itself. Markdown tables do not get them yet, so `markdown-1` stays unchanged.
- **Legacy Office.** `.doc`, `.xls`, and `.ppt` are registered as `legacy-office` and always skipped as `legacy-format`, so the reason tells the user to re-save, rather than reading `unsupported-extension`. No OLE parser is added.

## Consequences

- Entity-row chunks duplicate row text, so a matrix costs about twice the embeddings.
- A workbook is one table per sheet; several tables on one sheet share a header row. Merged cells hold their value in the first cell only.
- Dates use the number format alone; a number styled as a date in a custom way the format check does not recognize stays a number.
