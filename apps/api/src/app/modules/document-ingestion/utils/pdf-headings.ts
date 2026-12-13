import type { PdfHeading, PdfLine, PdfOutlineEntry } from '../types/pdf-line';

/** A heading that wraps over more lines than this is read as body text, and an outline title as not found. */
const MAX_HEADING_LINES = 3;
const MAX_HEADING_CHARS = 150;
const MAX_SIZE_LEVELS = 4;
/** A line is a heading candidate when its font is at least this many times the body font. */
const HEADING_SIZE_RATIO = 1.1;
/** Lines of one heading are closer together than this many font sizes. */
const HEADING_LINE_GAP = 1.6;

const letters = (text: string): string =>
  text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

const halfPoints = (size: number): number => Math.round(size * 2) / 2;

/**
 * Places each outline entry in the text: at the lines that hold its title when they are on the entry's page,
 * and otherwise at the top of that page. The lines of a found title leave the body text.
 */
export function outlineHeadings(
  lines: readonly PdfLine[],
  entries: readonly PdfOutlineEntry[],
): PdfHeading[] {
  const headings: PdfHeading[] = [];
  let cursor = 0;
  for (const entry of entries) {
    const key = letters(entry.title);
    if (key === '') continue;
    const pageStart = lines.findIndex((line) => line.page >= entry.page);
    const start = Math.max(cursor, pageStart === -1 ? lines.length : pageStart);
    const found = findTitle(lines, start, entry.page, key);
    headings.push({
      level: entry.level,
      name: entry.title,
      lineIndex: found?.lineIndex ?? start,
      lineCount: found?.lineCount ?? 0,
    });
    cursor = (found?.lineIndex ?? start) + (found?.lineCount ?? 0);
  }
  return headings;
}

function findTitle(
  lines: readonly PdfLine[],
  start: number,
  page: number,
  key: string,
): { lineIndex: number; lineCount: number } | undefined {
  for (let index = start; lines[index]?.page === page; index++) {
    let joined = '';
    for (let count = 1; count <= MAX_HEADING_LINES; count++) {
      const line = lines[index + count - 1];
      if (line?.page !== page) break;
      joined += letters(line.text);
      if (joined === key) return { lineIndex: index, lineCount: count };
      if (joined.length >= key.length) break;
    }
  }
  return undefined;
}

/**
 * Reads headings from font size: lines set clearly larger than the body font, which is the size most
 * characters have. The largest size is level 1, down to `MAX_SIZE_LEVELS`.
 */
export function sizeHeadings(lines: readonly PdfLine[]): PdfHeading[] {
  const bodySize = bodySizeOf(lines);
  if (bodySize === undefined) return [];

  const runs: { first: number; count: number; size: number }[] = [];
  lines.forEach((line, index) => {
    const size = halfPoints(line.size);
    if (
      size < bodySize * HEADING_SIZE_RATIO ||
      line.text.length > MAX_HEADING_CHARS
    ) {
      return;
    }
    const last = runs[runs.length - 1];
    const previous = lines[index - 1];
    const continues =
      last !== undefined &&
      last.first + last.count === index &&
      last.size === size &&
      last.count < MAX_HEADING_LINES &&
      previous.page === line.page &&
      previous.baseline - line.baseline <= HEADING_LINE_GAP * line.size;
    if (continues) last.count++;
    else runs.push({ first: index, count: 1, size });
  });

  const sizes = [...new Set(runs.map((run) => run.size))].sort((a, b) => b - a);
  return runs.map((run) => ({
    level: Math.min(sizes.indexOf(run.size) + 1, MAX_SIZE_LEVELS),
    name: lines
      .slice(run.first, run.first + run.count)
      .map((line) => line.text)
      .join(' '),
    lineIndex: run.first,
    lineCount: run.count,
  }));
}

/** The font size, in half points, that most characters are set in. */
function bodySizeOf(lines: readonly PdfLine[]): number | undefined {
  const charsBySize = new Map<number, number>();
  for (const line of lines) {
    const size = halfPoints(line.size);
    charsBySize.set(size, (charsBySize.get(size) ?? 0) + line.text.length);
  }
  let best: number | undefined;
  for (const [size, chars] of charsBySize) {
    if (best === undefined || chars > (charsBySize.get(best) ?? 0)) best = size;
  }
  return best;
}
