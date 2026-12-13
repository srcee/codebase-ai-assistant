# 0021: PDF documents

Status: accepted (Stage 12)

## Context

Specifications and manuals are often PDFs. A PDF has no structure beyond drawing instructions: text is placed on a page, and the reader has to rebuild lines, paragraphs, and headings. The parser runs in a parse worker (decision 0011), so it must not touch the filesystem or the network, and it must cite a page.

## Decision

- **Library.** `unpdf` 3.0.0 (MIT, no dependencies), pinned. Only its `unpdf/pdfjs` entry is imported: a self-contained build of pdf.js 6.5.438 that runs inside a worker thread without a separate worker file. The helper functions of `unpdf` itself are not used, because they look up `pdfjs-dist` and Node modules at runtime; `pdfjs-dist` and the optional native canvas package are not installed. Releases of `unpdf` before 1.0 bundle old pdf.js builds with known flaws, so the pin must not go down.
- **No resources, no generated code.** `getDocument` gets the bytes and `isEvalSupported: false`, `useSystemFonts: false`, `disableFontFace: true`, `useWorkerFetch: false`, `useWasm: false`, `enableXfa: false`, no range or stream loading, and `verbosity: 0` (pdf.js warnings can quote the document). No font, CMap, or WASM location is given, so pdf.js never reads a file or fetches anything; its Node file loader is only reached through those locations. Links, `$ref`-style references, and images are never followed or decoded.
- **Loading.** The package is ESM-only. Webpack leaves it external, so `parse-worker.js` loads it with `require()` (Node 22.12 or later) and the pinned version is in `dist/apps/api/package.json`. Jest compiles it to CommonJS with a small `@swc/core` transform (`jest.esm-vendor-transform.js`).
- **Lines.** Text items are joined in drawing order into lines: items on one baseline join, with a space where the gap is wide enough. Rotated text (watermarks, margin labels) is dropped, and control characters become spaces. Lines keep their font size and their distance from the bottom of the page.
- **Headers and footers.** In a PDF of at least three pages, a line in the top or bottom tenth of the page whose text, with digits ignored, appears on more than half of the pages with text is dropped. This removes running headers, footers, and page numbers.
- **Headings.** If the PDF has an outline, each entry that points at a page becomes a heading at the nesting level of the entry: the lines on that page that hold its title (one to three lines, compared by letters and digits) are the heading and leave the body text, and an entry whose title is not found starts at the top of its page. Without an outline, headings come from font size: lines set at least 1.1 times the body size (the size most characters have) and at most 150 characters; the sizes, largest first, give levels 1 to 4; the lines of a wrapped heading are merged.
- **Chunks.** Like Markdown: each section's text becomes `section` chunks titled with the heading path, and a window never crosses a heading. Text before the first heading gets a `page` locator and no title. Paragraphs start at a gap of more than 1.7 line heights or a page break; lines inside a paragraph keep their line breaks, so list items and table rows stay apart, and a word split by a hyphen at the end of a line is joined. Blocks go through `splitProseWindows` with the page number in place of line numbers, so a chunk cites the page its text starts on. Tables are not detected; they are prose.
- **Skips and failures.** A PDF with more than `PDF_MAX_PAGES` pages (default 500) is skipped as `too-many-pages` before any page is read. A PDF that needs a password is skipped as `encrypted`; one that opens with the empty user password is read, whatever its permission flags. A PDF with no text on any page is skipped as `no-text-layer`. Anything else pdf.js cannot read fails that file as `parse_failed`. pdf.js has no cap on objects, so the page cap, the parse timeout, and the worker memory limit bound the work.
- **Exclusions.** `ExclusionPolicyService` takes the source kind. The built-in `*.pdf` exclusion applies to code repositories only; document collections read PDFs. Secret filenames and custom patterns apply to both.
- **Versions.** `pdf-1`. The secret scan runs over the chunks, like every binary format.

## Consequences

- Text follows the order the file draws it. A PDF that draws its columns in another order than a person reads them, or places text by absolute position without structure, reads out of order; a table becomes lines of cell text.
- Without an outline, headings set in the body size (bold only) are not found.
- The page in a locator is the physical page number, not a printed page label. A window that starts with the overlap of the previous one cites the earlier page.
- PDFs that use predefined CJK CMaps without embedding them lose that text, because no CMap files are loaded.
- Scanned pages have no text to read until a later stage describes pages with a local vision model.
