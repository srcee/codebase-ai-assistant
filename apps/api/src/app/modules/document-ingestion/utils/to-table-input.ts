import type { TableInput } from './chunk-table-rows';

export interface SourceRow {
  /** 1-based row number in the source (record number in a CSV, row number in a sheet). */
  rowNumber: number;
  cells: readonly string[];
}

/**
 * The first non-empty row is the header; empty rows are dropped but keep their numbers, and columns that
 * are empty in every row are cut from the right. Undefined when there is no data row.
 */
export function toTableInput(
  rows: readonly SourceRow[],
  table: Pick<TableInput, 'title' | 'tableIndex' | 'sheet'>,
): TableInput | undefined {
  const filled = rows.filter(({ cells }) => cells.some((cell) => cell !== ''));
  const [header, ...data] = filled;
  if (header === undefined || data.length === 0) return undefined;
  const width = Math.max(
    ...filled.map(({ cells }) => lastFilledIndex(cells) + 1),
  );
  const pad = (cells: readonly string[]) =>
    Array.from({ length: width }, (_, index) => cells[index] ?? '');
  return {
    ...table,
    header: pad(header.cells),
    rows: data.map(({ cells }) => pad(cells)),
    firstRowNumber: data[0].rowNumber,
    rowNumbers: data.map(({ rowNumber }) => rowNumber),
    entityRows: true,
  };
}

function lastFilledIndex(cells: readonly string[]): number {
  for (let index = cells.length - 1; index >= 0; index--) {
    if (cells[index] !== '') return index;
  }
  return -1;
}
