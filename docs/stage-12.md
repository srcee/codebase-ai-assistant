# Stage 12 — PDF

**Goal:** Index PDF documents with page and section citations.

**Status:** Done (PR #38) except task 4 (table detection): tables in a PDF stay prose. PDFs in folder and upload collections are read page by page; headings come from the outline or font size; repeated headers and footers are dropped; encrypted, scanned, and over-cap files are skipped with a reason.

**Decision:** [0021 PDF documents](decisions/0021-pdf-documents.md)

**Notes:** `unpdf` 3.0.0 is used through its bundled pdf.js build (`unpdf/pdfjs`), with no font, CMap, WASM, or network access. `pdfjs-dist` was not used: it is far larger, pulls in an optional native canvas, and loads its worker from a file. The package is ESM-only, so Jest compiles it with `jest.esm-vendor-transform.js` and the built worker loads it with `require()`. pdf.js has no object cap, so `PDF_MAX_PAGES`, the parse timeout, and the worker memory limit bound the work. Code repositories keep the built-in `*.pdf` exclusion; document collections do not.

**Prerequisites:** Stages 10 and 11.

## Tasks

1. Choose and pin a PDF text extractor that runs in a worker without network access (candidates `unpdf`, `pdfjs-dist`). Disable any font or resource fetching.
2. Extract text per page with positions; rebuild reading order and paragraphs; drop repeated headers and footers (same text on most pages).
3. Detect headings from the outline, or from font size where there is no outline; chunk by section like Markdown, with locator `section` and `page`, or `page` when no structure is found.
4. Tables: detect simple ruled or aligned tables and pass them to the table chunker; otherwise keep them as prose.
5. Pages with no text layer (scanned): a PDF without any text is skipped with reason `no-text-layer`; Stage 16 can describe them once page rendering is available.
6. Page cap `PDF_MAX_PAGES` (reason `too-many-pages`); encrypted PDFs are skipped as `encrypted`.

## Tests

- Page numbers in locators match the source; headers and footers removed.
- Section headings become heading paths.
- Encrypted, scanned, and over-cap PDFs are skipped with reasons; a corrupt PDF fails that file only.

## Definition of Done

- A spec exported to PDF answers questions with page citations.
