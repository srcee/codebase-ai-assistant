/** Per-file parser limits from config; a file over a cap is skipped with a reason, never parsed partially. */
export interface ParseCaps {
  /** Non-empty cells across all sheets of a workbook (XLSX_MAX_CELLS). */
  maxCells: number;
  /** Pages of a PDF (PDF_MAX_PAGES). */
  maxPages: number;
  /** Sum of the uncompressed sizes of the archive entries a parser reads (ARCHIVE_MAX_UNCOMPRESSED_BYTES). */
  maxUncompressedBytes: number;
}
