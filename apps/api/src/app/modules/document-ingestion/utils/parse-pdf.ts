import { getDocument } from 'unpdf/pdfjs';
import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { ParseCaps } from '../types/parse-caps';
import type { ParseResult } from '../types/parse-result';
import type { PdfLine, PdfOutlineEntry } from '../types/pdf-line';
import { chunkPdf } from './chunk-pdf';
import { outlineHeadings, sizeHeadings } from './pdf-headings';
import { pageLines, type PdfTextItem } from './pdf-page-lines';
import { stripRepeatedLines } from './strip-repeated-lines';

type PdfDocument = Awaited<ReturnType<typeof getDocument>['promise']>;

interface OutlineNode {
  title: string;
  dest: unknown;
  items: readonly OutlineNode[];
}

/** pdf.js loads nothing: no fonts, CMaps, or WASM files, no remote resources, no generated code. */
const PDF_OPTIONS = {
  isEvalSupported: false,
  useSystemFonts: false,
  disableFontFace: true,
  useWorkerFetch: false,
  useWasm: false,
  isOffscreenCanvasSupported: false,
  enableXfa: false,
  disableRange: true,
  disableStream: true,
  disableAutoFetch: true,
  // Errors only: warnings can quote parts of the document.
  verbosity: 0,
} as const;

const MAX_OUTLINE_ENTRIES = 5000;

/**
 * Reads the text of each page with its position and font size, drops running headers and footers, and
 * chunks the result by outline entries, or by font size when the file has no usable outline. A PDF with
 * more than `caps.maxPages` pages is skipped before any page is read; an encrypted one cannot be opened
 * and is skipped; one without a text layer (scans) is skipped. Anything pdf.js cannot read throws.
 */
export async function parsePdf(
  bytes: Uint8Array,
  limits: ChunkLimits,
  caps: ParseCaps,
): Promise<ParseResult> {
  const task = getDocument({ data: bytes, ...PDF_OPTIONS });
  try {
    const pdf = await task.promise;
    if (pdf.numPages > caps.maxPages) {
      return { kind: 'skipped', reason: 'too-many-pages' };
    }
    const lines = stripRepeatedLines(await readLines(pdf));
    if (lines.length === 0) return { kind: 'skipped', reason: 'no-text-layer' };

    const outline = await readOutline(pdf);
    const headings =
      outline.length > 0
        ? outlineHeadings(lines, outline)
        : sizeHeadings(lines);
    return { kind: 'chunks', chunks: chunkPdf(lines, headings, limits) };
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException') {
      return { kind: 'skipped', reason: 'encrypted' };
    }
    throw error;
  } finally {
    await task.destroy();
  }
}

async function readLines(pdf: PdfDocument): Promise<PdfLine[]> {
  const lines: PdfLine[] = [];
  for (let number = 1; number <= pdf.numPages; number++) {
    const page = await pdf.getPage(number);
    const [, bottom, , top] = page.view;
    const content = await page.getTextContent();
    const items = content.items.filter(
      (item): item is typeof item & PdfTextItem => 'str' in item,
    );
    lines.push(
      ...pageLines(items, { page: number, bottom, height: top - bottom }),
    );
    page.cleanup();
  }
  return lines;
}

/** Outline entries that point at a page, in document order. A broken outline counts as none. */
async function readOutline(pdf: PdfDocument): Promise<PdfOutlineEntry[]> {
  const entries: PdfOutlineEntry[] = [];
  const visit = async (nodes: readonly OutlineNode[], level: number) => {
    for (const node of nodes) {
      if (entries.length >= MAX_OUTLINE_ENTRIES) return;
      const page = await pageOf(pdf, node.dest);
      if (page !== undefined && node.title.trim() !== '') {
        entries.push({ title: node.title, level, page });
      }
      await visit(node.items, level + 1);
    }
  };
  try {
    await visit((await pdf.getOutline()) ?? [], 1);
  } catch {
    return [];
  }
  return entries;
}

/** 1-based page of an outline destination, or undefined for actions, links, and unresolvable targets. */
async function pageOf(
  pdf: PdfDocument,
  dest: unknown,
): Promise<number | undefined> {
  try {
    const target =
      typeof dest === 'string' ? await pdf.getDestination(dest) : dest;
    const reference: unknown = Array.isArray(target) ? target[0] : undefined;
    if (typeof reference === 'number') return reference + 1;
    if (typeof reference === 'object' && reference !== null) {
      return (
        (await pdf.getPageIndex(reference as { num: number; gen: number })) + 1
      );
    }
  } catch {
    // A destination that does not resolve leaves the entry out.
  }
  return undefined;
}
