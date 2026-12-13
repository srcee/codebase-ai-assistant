import type { PdfLine } from '../types/pdf-line';

/** The fields of a pdf.js text item that line building uses. */
export interface PdfTextItem {
  str: string;
  /** Text matrix [a, b, c, d, x, y] in page units. */
  transform: readonly number[];
  width: number;
  hasEOL?: boolean;
}

interface OpenLine {
  text: string;
  size: number;
  baseline: number;
  /** Where the last item ends. */
  end: number;
  /** Characters of the item that set `size`; the longest item decides, so a drop cap or a footnote mark does not. */
  sizeChars: number;
}

/** Where a page sits: its number (1-based), and the lowest y and the height of its visible area. */
export interface PdfPageGeometry {
  page: number;
  bottom: number;
  height: number;
}

/** Items closer than this fraction of the font size to the baseline of the open line belong to it. */
const SAME_LINE_RATIO = 0.5;
/** A gap wider than this fraction of the font size is a space. */
const WORD_GAP_RATIO = 0.15;
/** Text turned by more than this slope (watermarks, margin labels) is left out. */
const UPRIGHT_SLOPE = 0.2;
const CONTROL_CHARACTERS = /\p{Cc}+/gu;

/**
 * Builds the lines of one page from its text items, in the order the file draws them. Items on one baseline
 * join into a line, with a space where the gap is wide enough; rotated text is dropped. Control characters
 * become spaces, because a NUL cannot be stored.
 */
export function pageLines(
  items: readonly PdfTextItem[],
  { page, bottom, height }: PdfPageGeometry,
): PdfLine[] {
  const lines: PdfLine[] = [];
  let open: OpenLine | undefined;
  const close = () => {
    const text = open?.text
      .replace(CONTROL_CHARACTERS, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (open && text) {
      lines.push({
        page,
        text,
        size: open.size,
        baseline: open.baseline - bottom,
        pageHeight: height,
      });
    }
    open = undefined;
  };

  for (const item of items) {
    const [a, b, , d, x, y] = item.transform;
    const size = Math.abs(d);
    if (
      item.str === '' ||
      size === 0 ||
      Math.abs(b) > Math.abs(a) * UPRIGHT_SLOPE
    ) {
      if (item.hasEOL) close();
      continue;
    }
    if (
      open &&
      Math.abs(y - open.baseline) > SAME_LINE_RATIO * Math.max(size, open.size)
    ) {
      close();
    }
    if (open && x - open.end < -open.size) close();

    if (!open) {
      open = {
        text: item.str,
        size,
        baseline: y,
        end: x + item.width,
        sizeChars: item.str.length,
      };
    } else {
      const spaced =
        x - open.end > WORD_GAP_RATIO * size &&
        !/\s$/.test(open.text) &&
        !/^\s/.test(item.str);
      open.text += `${spaced ? ' ' : ''}${item.str}`;
      open.end = x + item.width;
      if (item.str.length > open.sizeChars) {
        open.size = size;
        open.sizeChars = item.str.length;
      }
    }
    if (item.hasEOL) close();
  }
  close();
  return lines;
}
