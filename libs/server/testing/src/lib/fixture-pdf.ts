/** One line of a synthetic page; a bare string is body text. `gap` adds blank space above the line, in points. */
export type FixturePdfLine =
  | string
  | { text: string; size?: number; bold?: boolean; gap?: number };

export interface FixturePdfPage {
  /** Printed in the top margin and bottom margin; an empty `lines` list makes a page without a text layer. */
  header?: string;
  footer?: string;
  lines: readonly FixturePdfLine[];
}

export interface FixturePdfOutlineEntry {
  title: string;
  /** 1 for a top-level entry. */
  level: number;
  /** 1-based page the entry points at. */
  page: number;
}

export interface FixturePdfOptions {
  outline?: readonly FixturePdfOutlineEntry[];
  /** Adds a standard security handler whose user password is not empty, so the document cannot be opened. */
  encrypted?: boolean;
}

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const LEFT_MARGIN = 72;
const FIRST_BASELINE = 700;
const HEADER_BASELINE = 760;
const FOOTER_BASELINE = 30;
const MARGIN_TEXT_SIZE = 9;
const BODY_SIZE = 11;
const LEADING = 1.3;

const escapeText = (text: string): string =>
  text.replace(/[\\()]/g, (char) => `\\${char}`);

interface OutlineNode {
  entry: FixturePdfOutlineEntry;
  children: OutlineNode[];
  object: number;
}

/**
 * Builds a PDF whose text is laid out in standard Helvetica (regular as /F1, bold as /F2) at fixed
 * positions, so specs can rely on page numbers, font sizes, margins, and the outline. Text must be Latin-1.
 */
export function buildPdf(
  pages: readonly FixturePdfPage[],
  options: FixturePdfOptions = {},
): Uint8Array {
  const objects: string[] = [];
  const reserve = (): number => objects.push('');
  const catalog = reserve();
  const pageTree = reserve();
  const regular = reserve();
  const bold = reserve();
  objects[regular - 1] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
  objects[bold - 1] =
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';

  const pageObjects = pages.map((page) => {
    const content = reserve();
    const object = reserve();
    const stream = contentOf(page);
    objects[content - 1] =
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`;
    objects[object - 1] =
      `<< /Type /Page /Parent ${pageTree} 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] ` +
      `/Contents ${content} 0 R /Resources << /Font << /F1 ${regular} 0 R /F2 ${bold} 0 R >> >> >>`;
    return object;
  });
  objects[pageTree - 1] =
    `<< /Type /Pages /Kids [${pageObjects.map((object) => `${object} 0 R`).join(' ')}] /Count ${pages.length} >>`;

  const outlines = outlineOf(options.outline ?? [], objects, pageObjects);
  objects[catalog - 1] =
    `<< /Type /Catalog /Pages ${pageTree} 0 R${outlines === undefined ? '' : ` /Outlines ${outlines} 0 R`} >>`;

  let body = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const offset = body.length;
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = body.length;
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets) {
    body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  }
  const encrypt = options.encrypted
    ? ' /Encrypt << /Filter /Standard /V 1 /R 2 /O (00000000000000000000000000000000) /U (11111111111111111111111111111111) /P -4 >> /ID [(aaaaaaaaaaaaaaaa) (aaaaaaaaaaaaaaaa)]'
    : '';
  body += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R${encrypt} >>\nstartxref\n${xref}\n%%EOF\n`;
  return Uint8Array.from(Buffer.from(body, 'latin1'));
}

function contentOf(page: FixturePdfPage): string {
  const operations: string[] = [];
  const show = (text: string, size: number, baseline: number, isBold = false) =>
    operations.push(
      `BT /${isBold ? 'F2' : 'F1'} ${size} Tf ${LEFT_MARGIN} ${baseline.toFixed(2)} Td (${escapeText(text)}) Tj ET`,
    );
  if (page.header) show(page.header, MARGIN_TEXT_SIZE, HEADER_BASELINE);
  if (page.footer) show(page.footer, MARGIN_TEXT_SIZE, FOOTER_BASELINE);
  let baseline = FIRST_BASELINE;
  page.lines.forEach((line, index) => {
    const { text, size, isBold, gap } = describe(line);
    baseline -= (index === 0 ? 0 : size * LEADING) + gap;
    show(text, size, baseline, isBold);
  });
  return operations.join('\n');
}

function describe(line: FixturePdfLine) {
  return typeof line === 'string'
    ? { text: line, size: BODY_SIZE, isBold: false, gap: 0 }
    : {
        text: line.text,
        size: line.size ?? BODY_SIZE,
        isBold: line.bold ?? false,
        gap: line.gap ?? 0,
      };
}

/** Writes the outline objects and returns the number of the root, or undefined without entries. */
function outlineOf(
  entries: readonly FixturePdfOutlineEntry[],
  objects: string[],
  pageObjects: readonly number[],
): number | undefined {
  if (entries.length === 0) return undefined;
  const root = objects.push('');
  const top: OutlineNode[] = [];
  const stack: OutlineNode[] = [];
  for (const entry of entries) {
    const node: OutlineNode = {
      entry,
      children: [],
      object: objects.push(''),
    };
    while (stack.length >= entry.level) stack.pop();
    (stack.length === 0 ? top : stack[stack.length - 1].children).push(node);
    stack.push(node);
  }
  const write = (siblings: readonly OutlineNode[], parent: number) =>
    siblings.forEach((node, index) => {
      const page = pageObjects[node.entry.page - 1];
      const links = [
        `/Parent ${parent} 0 R`,
        index > 0 ? `/Prev ${siblings[index - 1].object} 0 R` : '',
        index < siblings.length - 1
          ? `/Next ${siblings[index + 1].object} 0 R`
          : '',
        node.children.length > 0
          ? `/First ${node.children[0].object} 0 R /Last ${node.children[node.children.length - 1].object} 0 R /Count ${node.children.length}`
          : '',
      ].join(' ');
      objects[node.object - 1] =
        `<< /Title (${escapeText(node.entry.title)}) /Dest [${page} 0 R /Fit] ${links} >>`;
      write(node.children, node.object);
    });
  write(top, root);
  objects[root - 1] =
    `<< /Type /Outlines /First ${top[0].object} 0 R /Last ${top[top.length - 1].object} 0 R /Count ${top.length} >>`;
  return root;
}
