# 0023: Word documents

Status: accepted (Stage 14)

## Context

Requirements and specifications are often Word files. A `.docx` is a zip package of XML parts; its structure (heading styles, lists, tables) is what citations need. The reader runs in a parse worker (decision 0011), so it may use no filesystem, network, or stream code.

## Decision

- **No converter library.** `mammoth` converts to HTML, but it loads `fs` and `path` to read linked images, `jszip` with the Node stream package, and `argparse`; this reader needs none of that. The package is read with `fflate` and `saxes` through `read-zip-entries.ts` and `read-xml.ts`, as workbooks are (decision 0020), and the items go straight to the chunker that Markdown and HTML share (`chunk-items.ts`), with no HTML in between.
- **Parts.** Only the main part (found through the package relationships, `word/document.xml` by default), `styles.xml`, and `numbering.xml` are inflated. Comments, headers, footers, footnotes, endnotes, and media are never inflated or read. Parts that would inflate past `ARCHIVE_MAX_UNCOMPRESSED_BYTES` skip the file as `archive-too-large`. `.docx`, `.docm`, and `.dotx` are one format; macros are never read or run. Version `docx-1`.
- **Encrypted files.** A password-protected Word file is an OLE container, not a zip archive, so a `.docx` that starts with the OLE signature is skipped as `encrypted`. Any other file that is not a Word package fails as `parse_failed`.
- **Headings.** A paragraph is a heading when its own outline level is 0 to 8 (level plus one), or its style is: a style id or name of the form `Heading 1` to `Heading 9` (the id of a built-in style is not localized), or a style with an outline level, followed along `basedOn` up to ten steps. `Title` is level 0, so it is the root of the paths below it. An outline level of 9 makes a paragraph body text.
- **Lists.** A paragraph with a numbering id (its own, or its style's) other than 0 is a list item. Consecutive items are one block: `-` for bulleted levels, `1.` counters per level for numbered ones, two spaces of indent per level. A level without a definition is bulleted.
- **Tables.** Rows whose `tblHeader` property is set are the header rows (several are joined per column); without them the first row is the header. A grid span repeats empty cells (capped at 100) and a vertically merged continuation cell is empty, so a merged value is in its first cell only. A nested table is the text of its cell. The rows go to the table chunker, with entity rows when the first column names an entity, as for spreadsheets and HTML.
- **Left out.** Deleted text and moved-from text; runs with the hidden (`vanish`) property; field codes (the result of a field is text); drawings, pictures, embedded objects, and their text boxes; the fallback copy of alternate content; records of earlier formatting; and paragraphs of a generated table of contents (styles `TOC1`, `TOC2`, `TOCHeading`, ...). Inserted text is kept, so the index holds the text as it reads with the tracked changes accepted. Embedded images are not read.
- **Locators.** `section` for text under a heading. Text before the first heading has no heading path and a `lines` locator whose numbers count body paragraphs, because a Word file has no lines.
- **Secrets.** The secret scan runs over the chunks, as for every binary format.

## Consequences

- Images, text boxes, headers, footers, and footnotes are not searchable until later stages read them.
- Text laid out in a table for appearance is read as a table with its first row as the header.
- A heading inside a table cell is text of that cell.
- A file whose headings use only direct formatting (large bold text) and no style has no heading path.
