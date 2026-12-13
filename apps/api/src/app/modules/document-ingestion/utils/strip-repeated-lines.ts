import type { PdfLine } from '../types/pdf-line';

/** Share of a page's height, from the top and from the bottom, in which a repeated line counts as a header or footer. */
const MARGIN_BAND = 0.1;
/** A line must repeat on more than this share of the pages that have text. */
const MIN_PAGE_SHARE = 0.5;
/** Fewer pages cannot tell a running header from content. */
const MIN_PAGES = 3;

/** Same text on every page once page numbers are ignored: "Page 3 of 9" and "Page 4 of 9" are one line. */
const repeatKey = (text: string): string =>
  text.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ');

const isInMargin = (line: PdfLine): boolean =>
  line.baseline >= line.pageHeight * (1 - MARGIN_BAND) ||
  line.baseline <= line.pageHeight * MARGIN_BAND;

/** Drops the lines in the top and bottom margins whose text repeats on most pages: running headers, footers, and page numbers. */
export function stripRepeatedLines(lines: readonly PdfLine[]): PdfLine[] {
  const pagesWithText = new Set(lines.map((line) => line.page));
  if (pagesWithText.size < MIN_PAGES) return [...lines];

  const pagesByKey = new Map<string, Set<number>>();
  for (const line of lines.filter(isInMargin)) {
    const key = repeatKey(line.text);
    const pages = pagesByKey.get(key) ?? new Set<number>();
    pages.add(line.page);
    pagesByKey.set(key, pages);
  }
  const repeated = new Set(
    [...pagesByKey]
      .filter(([, pages]) => pages.size > pagesWithText.size * MIN_PAGE_SHARE)
      .map(([key]) => key),
  );
  return lines.filter(
    (line) => !(isInMargin(line) && repeated.has(repeatKey(line.text))),
  );
}
