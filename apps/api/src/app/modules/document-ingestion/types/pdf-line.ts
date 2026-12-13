/** One line of text on a PDF page; positions are in points, measured from the bottom of the page. */
export interface PdfLine {
  /** 1-based. */
  page: number;
  text: string;
  /** Font size of the line's text. */
  size: number;
  baseline: number;
  pageHeight: number;
}

/** A heading found in a PDF. It stands in front of line `lineIndex` and covers the next `lineCount` lines, which hold its text. */
export interface PdfHeading {
  level: number;
  name: string;
  lineIndex: number;
  lineCount: number;
}

/** An outline (bookmark) entry that points at a page; `level` is 1 for a top-level entry. */
export interface PdfOutlineEntry {
  title: string;
  level: number;
  /** 1-based. */
  page: number;
}
