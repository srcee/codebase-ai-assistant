# Stage 14 — DOCX

**Goal:** Index Word documents with headings and tables.

**Status:** Done. `.docx`, `.docm`, and `.dotx` files in folder and upload collections are chunked by heading, with lists and tables kept; comments, tracked deletions, hidden text, and images are left out.

**Decision:** [0023 Word documents](decisions/0023-word-documents.md)

**Notes:** `mammoth` was not used. It is built to produce HTML, which this stage does not need, and it loads `fs` and `path` (to read linked images from disk), `jszip` with the Node stream package, and `argparse`, none of which a parse worker may use. The package is read with the existing `fflate` and `saxes` helpers instead, and the headings, lists, and tables go through the chunker that Markdown and HTML share. Tracked changes: deleted text is left out and inserted text is kept, so the index holds the text as it reads with the changes accepted. Embedded images are not read or counted: a parse result has no channel for a count, so Stage 16 reads them from the package.

**Prerequisites:** Stages 11 and 13.

## Tasks

1. Choose and pin a DOCX reader. The candidate `mammoth` was not used (see the notes); the package is read with `fflate` and `saxes` in the parse worker.
2. Map Word heading styles to headings; tables go to the table chunker.
3. Keep comments and tracked changes out by default; record that choice in the stage notes (comments are never read; deleted text is left out and inserted text is kept).
4. Embedded images are extracted and indexed through Stage 16 once it exists; until then they are not read (not done: they are not counted either, see the notes).
5. Basic limits: `DOCUMENT_MAX_BYTES` for the compressed size and `ARCHIVE_MAX_UNCOMPRESSED_BYTES` for the parts that are read.

## Tests

- Heading paths and table rows from a synthetic DOCX fixture.
- A corrupt DOCX fails that file only.

## Definition of Done

- A requirements document in DOCX answers questions with section citations.
