import { zipSync } from 'fflate';

/** Strings that sit where an OpenDocument parser must not read; none may reach a chunk. */
export const ODF_NEVER_INDEXED = {
  comment: 'comment-only-marker',
  footnote: 'footnote-only-marker',
  deletion: 'deletion-only-marker',
  frame: 'frame-only-marker',
  hidden: 'hidden-only-marker',
  contents: 'contents-only-marker',
  footer: 'footer-only-marker',
} as const;

export type FixtureOdtBlock =
  | string
  | { title: string }
  | { heading: string; level: number }
  | {
      list: readonly { text: string; items?: readonly string[] }[];
      numbered?: boolean;
    }
  | { table: readonly (readonly string[])[]; headerRows?: number }
  /** A paragraph with a space run, a tab, a line break, and text a parser must leave out around it. */
  | 'noise';

export type FixtureOdsCell =
  | string
  | number
  | null
  /** A cell that shows no text, only a stored value. */
  | { value: number }
  | { date: string; display: string };

export interface FixtureOdsSheet {
  name: string;
  rows: readonly (
    | readonly FixtureOdsCell[]
    | { repeat: number; cells: readonly FixtureOdsCell[] }
  )[];
}

export interface FixtureOdpSlide {
  title?: string;
  body?: readonly string[];
  table?: readonly (readonly string[])[];
  notes?: string;
  /** Adds a footer frame and a page-number frame, which repeat on every slide. */
  footer?: boolean;
}

const encode = (text: string) => new TextEncoder().encode(text);
const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const NAMESPACES = [
  'xmlns:office="urn:oasis:names:tc:opendocument:xmlns:office:1.0"',
  'xmlns:text="urn:oasis:names:tc:opendocument:xmlns:text:1.0"',
  'xmlns:table="urn:oasis:names:tc:opendocument:xmlns:table:1.0"',
  'xmlns:draw="urn:oasis:names:tc:opendocument:xmlns:drawing:1.0"',
  'xmlns:presentation="urn:oasis:names:tc:opendocument:xmlns:presentation:1.0"',
  'xmlns:style="urn:oasis:names:tc:opendocument:xmlns:style:1.0"',
  'xmlns:dc="http://purl.org/dc/elements/1.1/"',
].join(' ');

const MIME = {
  text: 'application/vnd.oasis.opendocument.text',
  spreadsheet: 'application/vnd.oasis.opendocument.spreadsheet',
  presentation: 'application/vnd.oasis.opendocument.presentation',
} as const;

const paragraph = (text: string, style = 'Standard') =>
  `<text:p text:style-name="${style}">${escape(text)}</text:p>`;

function odfPackage(
  mime: string,
  body: string,
  automaticStyles: string,
  encrypted: boolean,
): Uint8Array {
  return zipSync({
    mimetype: [encode(mime), { level: 0 }],
    'content.xml': encode(
      `<?xml version="1.0" encoding="UTF-8"?><office:document-content ${NAMESPACES}><office:automatic-styles>${automaticStyles}</office:automatic-styles><office:body>${body}</office:body></office:document-content>`,
    ),
    'META-INF/manifest.xml': encode(
      `<?xml version="1.0" encoding="UTF-8"?><manifest:manifest xmlns:manifest="urn:oasis:names:tc:opendocument:xmlns:manifest:1.0"><manifest:file-entry manifest:full-path="/" manifest:media-type="${mime}"/><manifest:file-entry manifest:full-path="content.xml" manifest:media-type="text/xml">${
        encrypted
          ? '<manifest:encryption-data manifest:checksum-type="SHA1/1K"/>'
          : ''
      }</manifest:file-entry></manifest:manifest>`,
    ),
  });
}

const LIST_STYLES =
  '<text:list-style style:name="Bullets"><text:list-level-style-bullet text:level="1"/><text:list-level-style-bullet text:level="2"/></text:list-style>' +
  '<text:list-style style:name="Numbers"><text:list-level-style-number text:level="1"/><text:list-level-style-number text:level="2"/></text:list-style>';

function listXml(
  items: readonly { text: string; items?: readonly string[] }[],
  numbered: boolean,
): string {
  const style = numbered ? 'Numbers' : 'Bullets';
  return `<text:list text:style-name="${style}">${items
    .map(
      (item) =>
        `<text:list-item>${paragraph(item.text)}${
          item.items
            ? `<text:list><text:list-item>${item.items.map((sub) => paragraph(sub)).join('</text:list-item><text:list-item>')}</text:list-item></text:list>`
            : ''
        }</text:list-item>`,
    )
    .join('')}</text:list>`;
}

function tableXml(
  rows: readonly (readonly string[])[],
  headerRows = 0,
): string {
  const rowXml = (cells: readonly string[]) =>
    `<table:table-row>${cells
      .map(
        (cell) =>
          `<table:table-cell office:value-type="string">${paragraph(cell)}</table:table-cell>`,
      )
      .join('')}</table:table-row>`;
  const head = rows.slice(0, headerRows);
  return `<table:table table:name="Table1">${
    head.length > 0
      ? `<table:table-header-rows>${head.map(rowXml).join('')}</table:table-header-rows>`
      : ''
  }${rows.slice(headerRows).map(rowXml).join('')}</table:table>`;
}

const NOISE =
  `<text:p text:style-name="Standard">Kept<text:s text:c="2"/>text<text:tab/>after tab<text:line-break/>after break` +
  `<office:annotation><dc:creator>a</dc:creator><text:p>${ODF_NEVER_INDEXED.comment}</text:p></office:annotation>` +
  `<text:note text:note-class="footnote"><text:note-body><text:p>${ODF_NEVER_INDEXED.footnote}</text:p></text:note-body></text:note>` +
  `<draw:frame><draw:text-box><text:p>${ODF_NEVER_INDEXED.frame}</text:p></draw:text-box></draw:frame>` +
  `<text:change text:change-id="ct1"/> inserted</text:p>` +
  `<text:section text:display="none">${paragraph(ODF_NEVER_INDEXED.hidden)}</text:section>` +
  `<text:table-of-content><text:index-body>${paragraph(ODF_NEVER_INDEXED.contents)}</text:index-body></text:table-of-content>`;

const TRACKED_CHANGES = `<text:tracked-changes><text:changed-region text:id="ct1"><text:deletion>${paragraph(ODF_NEVER_INDEXED.deletion)}</text:deletion></text:changed-region></text:tracked-changes>`;

/** Builds a text document laid out like LibreOffice's output. A bare string is a body paragraph. */
export function buildOdt(
  blocks: readonly FixtureOdtBlock[],
  options: { encrypted?: boolean } = {},
): Uint8Array {
  const body = blocks
    .map((block) => {
      if (block === 'noise') return NOISE;
      if (typeof block === 'string') return paragraph(block);
      if ('title' in block) return paragraph(block.title, 'Title');
      if ('heading' in block) {
        return `<text:h text:style-name="Heading" text:outline-level="${block.level}">${escape(block.heading)}</text:h>`;
      }
      if ('list' in block) return listXml(block.list, block.numbered ?? false);
      return tableXml(block.table, block.headerRows);
    })
    .join('');
  return odfPackage(
    MIME.text,
    `<office:text>${TRACKED_CHANGES}${body}</office:text>`,
    LIST_STYLES,
    options.encrypted ?? false,
  );
}

function cellXml(cell: FixtureOdsCell): string {
  if (cell === null) return '<table:table-cell/>';
  if (typeof cell === 'string') {
    return `<table:table-cell office:value-type="string">${paragraph(cell)}</table:table-cell>`;
  }
  if (typeof cell === 'number') {
    return `<table:table-cell office:value-type="float" office:value="${cell}">${paragraph(String(cell))}</table:table-cell>`;
  }
  if ('value' in cell) {
    return `<table:table-cell office:value-type="float" office:value="${cell.value}"/>`;
  }
  return `<table:table-cell office:value-type="date" office:date-value="${cell.date}">${paragraph(cell.display)}</table:table-cell>`;
}

/**
 * Builds a spreadsheet laid out like LibreOffice's output: every row ends with a run of empty repeated
 * cells and every sheet with a huge run of empty repeated rows. A `{ repeat, cells }` row is stored once.
 */
export function buildOds(
  sheets: readonly FixtureOdsSheet[],
  options: { encrypted?: boolean } = {},
): Uint8Array {
  const body = sheets
    .map(
      (sheet) =>
        `<table:table table:name="${escape(sheet.name)}">${sheet.rows
          .map((row) => {
            const { repeat, cells } = Array.isArray(row)
              ? { repeat: 1, cells: row }
              : (row as { repeat: number; cells: readonly FixtureOdsCell[] });
            return `<table:table-row${repeat > 1 ? ` table:number-rows-repeated="${repeat}"` : ''}>${cells.map(cellXml).join('')}<table:table-cell table:number-columns-repeated="1020"/></table:table-row>`;
          })
          .join(
            '',
          )}<table:table-row table:number-rows-repeated="1048000"><table:table-cell table:number-columns-repeated="1024"/></table:table-row>` +
        `<table:shapes><draw:frame><draw:text-box>${paragraph(ODF_NEVER_INDEXED.frame)}</draw:text-box></draw:frame></table:shapes></table:table>`,
    )
    .join('');
  return odfPackage(
    MIME.spreadsheet,
    `<office:spreadsheet>${body}</office:spreadsheet>`,
    '',
    options.encrypted ?? false,
  );
}

const frame = (presentationClass: string | undefined, inner: string): string =>
  `<draw:frame${presentationClass ? ` presentation:class="${presentationClass}"` : ''}>${inner}</draw:frame>`;

const textBox = (paragraphs: readonly string[]) =>
  `<draw:text-box>${paragraphs.map((text) => paragraph(text)).join('')}</draw:text-box>`;

/** Builds a presentation laid out like LibreOffice's output, one `draw:page` per slide. */
export function buildOdp(
  slides: readonly FixtureOdpSlide[],
  options: { encrypted?: boolean } = {},
): Uint8Array {
  const body = slides
    .map((slide, index) => {
      const parts = [
        slide.title === undefined ? '' : frame('title', textBox([slide.title])),
        slide.body === undefined ? '' : frame('outline', textBox(slide.body)),
        slide.table === undefined
          ? ''
          : frame(undefined, tableXml(slide.table)),
        slide.footer
          ? frame('footer', textBox([ODF_NEVER_INDEXED.footer])) +
            frame('page-number', textBox(['9']))
          : '',
        slide.notes === undefined
          ? ''
          : `<presentation:notes><draw:page-thumbnail/>${frame('notes', textBox(slide.notes.split('\n')))}</presentation:notes>`,
        `<office:annotation><text:p>${ODF_NEVER_INDEXED.comment}</text:p></office:annotation>`,
      ].join('');
      return `<draw:page draw:name="page${index + 1}">${parts}</draw:page>`;
    })
    .join('');
  return odfPackage(
    MIME.presentation,
    `<office:presentation>${body}</office:presentation>`,
    '',
    options.encrypted ?? false,
  );
}
