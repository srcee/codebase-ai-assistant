import { parse } from 'csv-parse/sync';
import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { DocumentChunk } from '../types/document-chunk';
import { cellText } from './cell-text';
import { chunkTableRows } from './chunk-table-rows';
import { detectDelimiter, type Delimiter } from './detect-delimiter';
import { toTableInput } from './to-table-input';

/**
 * One table per file. Rows are numbered by record, as a spreadsheet would show them, so a quoted value
 * spanning lines is still one row. Ragged rows and stray quotes are accepted rather than failing the file.
 */
export function chunkDelimitedText(
  text: string,
  limits: ChunkLimits,
  delimiter: Delimiter = detectDelimiter(text),
): DocumentChunk[] {
  const records: string[][] = parse(text, {
    delimiter,
    relax_column_count: true,
    relax_quotes: true,
    skip_empty_lines: false,
  });
  const table = toTableInput(
    records.map((cells, index) => ({
      rowNumber: index + 1,
      cells: cells.map(cellText),
    })),
    { title: null, tableIndex: 1 },
  );
  return table === undefined ? [] : chunkTableRows(table, limits);
}

export const chunkCsv = (text: string, limits: ChunkLimits) =>
  chunkDelimitedText(text, limits);

export const chunkTsv = (text: string, limits: ChunkLimits) =>
  chunkDelimitedText(text, limits, '\t');
