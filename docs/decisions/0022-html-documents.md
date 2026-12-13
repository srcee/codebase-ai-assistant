# 0022: HTML documents

Status: accepted (Stage 13)

## Context

Wiki and knowledge-base pages (Confluence space exports, Notion exports, saved pages) arrive as HTML. The text is wrapped in page chrome, and the structure that matters for citations is the heading outline and the tables. Pages are untrusted input: they may carry scripts, hidden text, and remote references.

## Decision

- **Library.** `parse5` 8.1.1 (MIT), pinned, builds a tree by the HTML specification. It has one dependency (`entities`, no dependencies of its own), no filesystem or network code, and is only used to build the tree: no script runs and no resource is fetched. `htmlparser2` was not chosen because it needs five packages and is lenient where the specification defines exactly what the tree looks like. The package is ESM-only; the built API loads it with `require()` on Node 22.12 or later, and Jest compiles it to CommonJS.
- **Format.** `.html` and `.htm`, a text format: strict UTF-8, the binary sniff, and the secret scan of the whole text run as for Markdown, then the secret scan runs again over the chunks. Version `html-1`.
- **Text.** The walk keeps headings, text blocks, lists, `<pre>` text, and tables, in document order. Link text stays and `href` is dropped; images contribute their `alt` text. `<br>` is a line break and other whitespace collapses. Attributes are never read except `alt`, `colspan`, and those that hide an element, and comments are ignored, so event handlers and data attributes cannot reach a chunk.
- **Left out.** Scripts, styles, `<head>`, `<noscript>`, `<template>`, SVG and MathML, frames, embedded objects, media, dialogs, and form controls; elements with `hidden`, `aria-hidden="true"`, or an inline `display: none` or `visibility: hidden`; and page chrome. The chrome rules are data in `constants/html-boilerplate.ts`: `<nav>`, `<footer>`, the ARIA landmarks `navigation`, `banner`, and `contentinfo`, breadcrumbs, and the Confluence export's header trail, footer, page metadata, and sidebars. A Notion table of contents is a `<nav>`. A page with other markup keeps its chrome as text.
- **Headings.** `h1` to `h6` give the heading path. The page `<title>` is the root of every path, unless the first heading is the title itself, or the title is that heading followed by a site name after `-`, `–`, `—`, or `|`; the title is then not repeated. Text before the first heading sits under the title; without a title it has no heading path and a `lines` locator holding the source line numbers.
- **Chunks.** The heading-and-table chunking of Markdown is shared (`chunk-items.ts`): a section's text becomes `section` chunks titled with the path, a window never crosses a heading, and a list or code block is one block that is split only when it does not fit.
- **Tables.** The `<thead>` rows (several are joined per column), or the first row without a `<thead>`, name the columns, and the other rows go to the table chunker as `table_rows` chunks, with one chunk per row when the first column names an entity, as for spreadsheets. A column span adds empty cells (capped at 100), empty rows are left out, and a nested table counts as the text of its cell. A table whose every row starts with a header cell (a Notion properties table) is a list of properties and becomes `Name: value` lines of prose. A table without data rows is one line.

## Consequences

- Row numbers of an HTML table count the rows that are kept, not the source rows.
- Text laid out by a table (a layout grid) is read as a table, with its first row as the header.
- A heading inside a list item or a table cell is text of that item or cell, not a section.
- The chrome rules follow the markup of the exports as modelled by the synthetic fixtures; real exports may need more rules.
