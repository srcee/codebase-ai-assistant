# 0024: Presentations and OpenDocument

Status: accepted (Stage 14b)

## Context

Slide decks and OpenDocument files (`.odt`, `.ods`, `.odp`) are zip packages of XML, like workbooks (decision 0020) and Word files (decision 0023). They need the same worker-safe reading and the same chunkers, with a citation for each slide.

## Decision

- **No new library.** Parts are read with `fflate` and `saxes` through `read-zip-entries.ts` and `read-xml.ts`. Only the parts a parser needs are inflated; media, comments, layouts, masters, and styles never are. Parts over `ARCHIVE_MAX_UNCOMPRESSED_BYTES` skip the file as `archive-too-large`.
- **Formats.** `pptx` (`.pptx`, `.pptm`, `.potx`; macros are never read or run), `odt`, `ods`, and `odp`, versions `pptx-1`, `odt-1`, `ods-1`, and `odp-1`. RTF is not supported.
- **Slides.** A slide is a page. The chunks of a slide (`chunk-slides.ts`, shared by PowerPoint and OpenDocument) have the slide title as `title` and heading path with a `section` locator and the slide number as `page`, or a `page` locator for a slide without a title. The text of the other shapes follows in drawing order, then the speaker notes as a block that starts with `Speaker notes:`. A window never crosses a slide, and a slide without text has no chunks. `PDF_MAX_PAGES` caps the slides of a presentation (`too-many-pages`).
- **PowerPoint.** The slide order is the one in `presentation.xml`, resolved through its relationships, not the order of the files. The title is the `title` or `ctrTitle` placeholder; slide-number, date, footer, and header placeholders are left out; the first choice of alternate content is read and its fallback copy is not. A table is one paragraph per row with the cells joined by `|`. Notes come from the body placeholder of the slide's notes part. A password-protected file is an OLE container and is skipped as `encrypted`.
- **OpenDocument text.** `text:h` with its outline level (and a paragraph in the `Title` style as level 0) gives the heading path, through the same chunker as Word and HTML. Lists are one block with `-` or `1.` markers by the list style of their level (read from the automatic styles that precede the body), and tables go to the table chunker, with `table:table-header-rows` as the header. Text before the first heading has a `lines` locator whose numbers count body paragraphs.
- **OpenDocument spreadsheets.** One table per sheet, titled by the sheet name with locator `sheet`, through `toTableInput` and the table chunker. A cell is the text it displays (formatted as the user sees it); a cell that shows no text uses its stored value. A repeated empty row adds only to the row numbers, trailing empty cells are cut, rows are numbered by position including repeats, and a row's width stops at 16384 columns. Non-empty cells, repeats included, count against `XLSX_MAX_CELLS` (`too-many-cells`).
- **OpenDocument presentations.** Each `draw:page` is a slide; the frame with `presentation:class="title"` is the title, frames of the footer, header, date, and page-number classes are left out, and the text of `presentation:notes` is the speaker notes.
- **Left out in OpenDocument.** Comments (`office:annotation`), footnotes and endnotes, tracked-change records (the deleted text lives only there; inserted text is body text), frames in text and spreadsheet documents (text boxes, pictures, charts), hidden sections, hidden text and paragraphs, and generated indexes (table of contents, bibliography, and so on).
- **Encryption.** A package whose manifest has an encryption entry is skipped as `encrypted`; its `content.xml` is unreadable.
- **Secrets.** The secret scan runs over the chunks, as for every binary format.

## Consequences

- Text in frames of text documents, slide master text, charts, and pictures is not searchable.
- A heading made only by direct formatting has no heading path in `.odt`.
- A speaker note is cited with its slide.
- A table on a slide is prose, so its header is not repeated per row.
- Hidden slides are read like the others.
