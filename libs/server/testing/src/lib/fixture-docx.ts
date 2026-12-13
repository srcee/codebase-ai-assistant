import { zipSync } from 'fflate';

/** Strings that sit in parts of a Word file that are never text of the document; none may reach a chunk. */
export const DOCX_NEVER_INDEXED = {
  comment: 'comment-only-marker',
  deletion: 'deletion-only-marker',
  hidden: 'hidden-only-marker',
  textBox: 'text-box-only-marker',
  fieldCode: 'field-code-only-marker',
  header: 'header-only-marker',
  contents: 'contents-only-marker',
} as const;

/** A run of text; `deleted` and `inserted` are tracked changes, and `hidden` text has the vanish property. A tab or line feed in the text becomes a tab or break. */
export type FixtureDocxRun =
  | string
  | {
      text: string;
      deleted?: boolean;
      inserted?: boolean;
      hidden?: boolean;
      /** A complex field: this instruction (field code) with `text` as its result. */
      field?: string;
    };

export interface FixtureDocxParagraph {
  text: string | readonly FixtureDocxRun[];
  /** Style id: Title, Heading1 to Heading3, Requirement (based on Heading2), ListBullet, TOC1, or Normal. */
  style?: string;
  /** Outline level from 0, set on the paragraph itself. */
  outline?: number;
  /** `numId` 1 is a bulleted list and 2 a numbered one. */
  list?: { numId: number; level?: number };
  /** Adds a drawing with a text box, which is not text of the document. */
  drawing?: boolean;
}

export type FixtureDocxCell =
  | string
  | { text: string; span?: number; merge?: 'restart' | 'continue' };

export interface FixtureDocxTable {
  table: readonly (readonly FixtureDocxCell[])[];
  /** Rows at the top marked as repeated header rows. */
  headerRows?: number;
}

export type FixtureDocxBlock = string | FixtureDocxParagraph | FixtureDocxTable;

const encode = (text: string) => new TextEncoder().encode(text);
const escape = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

const textXml = (text: string, element: 't' | 'delText'): string =>
  text
    .split(/(\t|\n)/)
    .map((part) =>
      part === '\t'
        ? '<w:tab/>'
        : part === '\n'
          ? '<w:br/>'
          : part === ''
            ? ''
            : `<w:${element} xml:space="preserve">${escape(part)}</w:${element}>`,
    )
    .join('');

function runXml(run: FixtureDocxRun): string {
  if (typeof run === 'string') return `<w:r>${textXml(run, 't')}</w:r>`;
  if (run.field !== undefined) {
    return (
      '<w:r><w:fldChar w:fldCharType="begin"/></w:r>' +
      `<w:r><w:instrText xml:space="preserve">${escape(run.field)}</w:instrText></w:r>` +
      '<w:r><w:fldChar w:fldCharType="separate"/></w:r>' +
      `<w:r>${textXml(run.text, 't')}</w:r>` +
      '<w:r><w:fldChar w:fldCharType="end"/></w:r>'
    );
  }
  if (run.deleted) {
    return `<w:del w:id="1" w:author="a"><w:r>${textXml(run.text, 'delText')}</w:r></w:del>`;
  }
  const properties = run.hidden ? '<w:rPr><w:vanish/></w:rPr>' : '';
  const xml = `<w:r>${properties}${textXml(run.text, 't')}</w:r>`;
  return run.inserted ? `<w:ins w:id="2" w:author="a">${xml}</w:ins>` : xml;
}

function paragraphXml(paragraph: FixtureDocxParagraph): string {
  const properties = [
    paragraph.style ? `<w:pStyle w:val="${paragraph.style}"/>` : '',
    paragraph.list
      ? `<w:numPr><w:ilvl w:val="${paragraph.list.level ?? 0}"/><w:numId w:val="${paragraph.list.numId}"/></w:numPr>`
      : '',
    paragraph.outline === undefined
      ? ''
      : `<w:outlineLvl w:val="${paragraph.outline}"/>`,
  ].join('');
  const runs =
    typeof paragraph.text === 'string' ? [paragraph.text] : [...paragraph.text];
  const drawing = paragraph.drawing
    ? `<w:r><w:drawing><wp:inline><wp:docPr id="1" name="Picture"/><a:graphic><a:graphicData><wps:txbx><w:txbxContent><w:p><w:r><w:t>${DOCX_NEVER_INDEXED.textBox}</w:t></w:r></w:p></w:txbxContent></wps:txbx></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`
    : '';
  return `<w:p>${properties ? `<w:pPr>${properties}</w:pPr>` : ''}${runs.map(runXml).join('')}${drawing}</w:p>`;
}

function tableXml(table: FixtureDocxTable): string {
  const rows = table.table
    .map((cells, index) => {
      const header =
        index < (table.headerRows ?? 0)
          ? '<w:trPr><w:tblHeader/></w:trPr>'
          : '';
      const xml = cells
        .map((cell) => {
          const { text, span, merge } =
            typeof cell === 'string'
              ? { text: cell, span: undefined, merge: undefined }
              : cell;
          const properties =
            (span ? `<w:gridSpan w:val="${span}"/>` : '') +
            (merge === 'restart' ? '<w:vMerge w:val="restart"/>' : '') +
            (merge === 'continue' ? '<w:vMerge/>' : '');
          return `<w:tc><w:tcPr>${properties}</w:tcPr><w:p>${runXml(text)}</w:p></w:tc>`;
        })
        .join('');
      return `<w:tr>${header}${xml}</w:tr>`;
    })
    .join('');
  return `<w:tbl><w:tblPr/>${rows}</w:tbl>`;
}

const style = (id: string, name: string, extra = ''): string =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>${extra}</w:style>`;
const outline = (level: number) =>
  `<w:pPr><w:outlineLvl w:val="${level}"/></w:pPr>`;

const STYLES = `
${style('Normal', 'Normal')}
${style('Title', 'Title')}
${style('Heading1', 'heading 1', `<w:basedOn w:val="Normal"/>${outline(0)}`)}
${style('Heading2', 'heading 2', `<w:basedOn w:val="Normal"/>${outline(1)}`)}
${style('Heading3', 'heading 3', `<w:basedOn w:val="Normal"/>${outline(2)}`)}
${style('Requirement', 'Requirement', '<w:basedOn w:val="Heading2"/>')}
${style('ListBullet', 'List Bullet', '<w:pPr><w:numPr><w:numId w:val="1"/></w:numPr></w:pPr>')}
${style('TOC1', 'toc 1')}
`;

const NUMBERING = `
<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/></w:lvl></w:abstractNum>
<w:abstractNum w:abstractNumId="1"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl><w:lvl w:ilvl="1"><w:numFmt w:val="lowerLetter"/></w:lvl></w:abstractNum>
<w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>
<w:num w:numId="2"><w:abstractNumId w:val="1"/></w:num>
`;

const part = (name: string, root: string, body: string) => ({
  [name]: encode(
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><${root} xmlns:w="${W}" xmlns:r="${R}" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:wps="http://schemas.microsoft.com/office/word/2010/wordprocessingShape">${body}</${root}>`,
  ),
});

/**
 * Builds a Word package laid out like Word's own output: the body, styles, and numbering, plus a comments part
 * and a header that the parser must not read. A bare string is a body paragraph.
 */
export function buildDocx(blocks: readonly FixtureDocxBlock[]): Uint8Array {
  const body = blocks
    .map((block) =>
      typeof block === 'string'
        ? paragraphXml({ text: block })
        : 'table' in block
          ? tableXml(block)
          : paragraphXml(block),
    )
    .join('');
  return zipSync({
    '[Content_Types].xml': encode(
      '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="xml" ContentType="application/xml"/></Types>',
    ),
    '_rels/.rels': encode(
      `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/officeDocument" Target="word/document.xml"/></Relationships>`,
    ),
    ...part('word/document.xml', 'w:document', `<w:body>${body}</w:body>`),
    ...part('word/styles.xml', 'w:styles', STYLES),
    ...part('word/numbering.xml', 'w:numbering', NUMBERING),
    ...part(
      'word/comments.xml',
      'w:comments',
      `<w:comment w:id="0"><w:p><w:r><w:t>${DOCX_NEVER_INDEXED.comment}</w:t></w:r></w:p></w:comment>`,
    ),
    ...part(
      'word/header1.xml',
      'w:hdr',
      `<w:p><w:r><w:t>${DOCX_NEVER_INDEXED.header}</w:t></w:r></w:p>`,
    ),
  });
}
