# Stage 13 — HTML Exports (Confluence, Notion)

**Goal:** Index HTML exports of wiki and knowledge-base pages with heading-aware chunks and tables.

**Status:** Done (PR #39) except task 6 (zip upload): HTML pages in folder and upload collections are chunked by heading, with tables, lists, and code kept whole and page chrome left out. A zip of an export is not unpacked; its folder is.

**Decision:** [0022 HTML documents](decisions/0022-html-documents.md)

**Notes:** `parse5` 8.1.1 was chosen over `htmlparser2`: it builds the tree the HTML specification defines (implied `<tbody>`, misnested tags), has one dependency without dependencies of its own, and no filesystem or network code. The Confluence and Notion boilerplate rules are matched against synthetic fixtures that follow the markup of their exports, so a real export may need more rules. The heading-and-table chunking that Markdown used moved into `chunk-items.ts` and is shared; Markdown chunks are unchanged (`markdown-1`).

**Prerequisites:** Stages 10 and 11.

## Tasks

1. Choose and pin an HTML parser (candidates `parse5`, `htmlparser2`). Parsing only: no script execution, no resource loading, no network.
2. Convert HTML to a heading tree: `h1`-`h6` give heading paths, the page `<title>` is the root.
3. Remove navigation, sidebars, breadcrumbs, and footers common to Confluence and Notion exports (selector list in a constants file).
4. Tables go to the table chunker; lists and code blocks stay intact within a chunk.
5. Links between exported pages are kept as text so the model sees page names; attachments in the export folder are indexed by their own format.
6. Exports usually arrive as a folder or a zip. Folder collections handle folders; zip upload is unpacked into the collection with the basic size limits (not done: a zip upload would need its own limits and path rules, so it is left to a later stage).

## Tests

- Heading paths from nested headings; boilerplate removed.
- Confluence and Notion fixture exports (synthetic) produce the expected sections and tables.
- `<script>` content and inline event handlers never reach chunks.

## Definition of Done

- A synthetic Confluence space export answers questions with section citations.
