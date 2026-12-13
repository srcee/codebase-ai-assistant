import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { DocumentChunk } from '../types/document-chunk';
import type { PdfHeading, PdfLine } from '../types/pdf-line';
import type { ProseBlock } from '../types/prose-block';
import { headingName, titleOf } from './heading-path';
import { splitProseWindows } from './split-prose-windows';
import { toDocumentChunk } from './to-document-chunk';

interface OpenHeading {
  level: number;
  name: string;
}

/** A line further below the previous one than this many font sizes starts a new paragraph. */
const PARAGRAPH_GAP = 1.7;

/**
 * Splits the lines of a PDF by headings, like Markdown: each section's text becomes `section` chunks with
 * the heading path as title, and a window never crosses a heading. Text before the first heading becomes
 * `page` chunks. A chunk cites the page its text starts on. Lines inside a paragraph keep their line breaks,
 * so list items and table rows stay apart.
 */
export function chunkPdf(
  lines: readonly PdfLine[],
  headings: readonly PdfHeading[],
  limits: ChunkLimits,
): DocumentChunk[] {
  const chunks: DocumentChunk[] = [];
  const open: OpenHeading[] = [];
  let blocks: ProseBlock[] = [];
  let paragraph: PdfLine[] = [];
  const endParagraph = () => {
    if (paragraph.length > 0) blocks.push(blockOf(paragraph));
    paragraph = [];
  };
  const endSection = () => {
    endParagraph();
    chunks.push(...proseChunks(blocks, open, limits));
    blocks = [];
  };

  const consumed = new Set<number>();
  for (const heading of headings) {
    for (let count = 0; count < heading.lineCount; count++) {
      consumed.add(heading.lineIndex + count);
    }
  }
  let nextHeading = 0;
  const sorted = [...headings].sort((a, b) => a.lineIndex - b.lineIndex);

  for (let index = 0; index <= lines.length; index++) {
    while (sorted[nextHeading]?.lineIndex === index) {
      const heading = sorted[nextHeading++];
      endSection();
      while (open.length > 0 && open[open.length - 1].level >= heading.level) {
        open.pop();
      }
      open.push({ level: heading.level, name: headingName(heading.name) });
    }
    if (index === lines.length || consumed.has(index)) continue;

    const line = lines[index];
    const previous = paragraph[paragraph.length - 1];
    if (previous && startsNewParagraph(previous, line)) endParagraph();
    paragraph.push(line);
  }
  endSection();
  return chunks;
}

function startsNewParagraph(previous: PdfLine, line: PdfLine): boolean {
  return (
    previous.page !== line.page ||
    previous.baseline - line.baseline >
      PARAGRAPH_GAP * Math.max(previous.size, line.size)
  );
}

/** The `startLine` and `endLine` of a block hold its page, so a window knows the page it starts on. */
function blockOf(paragraph: readonly PdfLine[]): ProseBlock {
  const page = paragraph[0].page;
  return { text: joinLines(paragraph), startLine: page, endLine: page };
}

/** Joins lines with line breaks, and a word that a hyphen split at the end of a line back into one. */
function joinLines(paragraph: readonly PdfLine[]): string {
  let text = paragraph[0].text;
  for (const { text: next } of paragraph.slice(1)) {
    text =
      /\p{L}-$/u.test(text) && /^\p{Ll}/u.test(next)
        ? `${text.slice(0, -1)}${next}`
        : `${text}\n${next}`;
  }
  return text;
}

function proseChunks(
  blocks: readonly ProseBlock[],
  open: readonly OpenHeading[],
  limits: ChunkLimits,
): DocumentChunk[] {
  if (open.length === 0) {
    return splitProseWindows(
      blocks,
      limits.chunkMaxChars,
      limits.chunkOverlapChars,
    ).map((window) =>
      toDocumentChunk({
        title: null,
        contentKind: 'prose',
        locator: { kind: 'page', page: window.startLine },
        content: window.text,
      }),
    );
  }
  const headingPath = open.map((heading) => heading.name);
  const title = titleOf(headingPath, limits.chunkMaxChars);
  const prefix = `${title}\n\n`;
  return splitProseWindows(
    blocks,
    limits.chunkMaxChars - prefix.length,
    limits.chunkOverlapChars,
  ).map((window) =>
    toDocumentChunk({
      title,
      contentKind: 'prose',
      locator: { kind: 'section', headingPath, page: window.startLine },
      content: `${prefix}${window.text}`,
    }),
  );
}
