import type { ChunkItem } from './chunk-items';

export interface TableCell {
  text: string;
  /** A header cell (`<th>`); only HTML marks them. */
  header: boolean;
}

export interface TableRow {
  cells: TableCell[];
  /** The row sits in a table head (`<thead>`, or a repeated header row of a Word table). */
  inHead: boolean;
}

/** A column span repeats an empty cell, as a merged cell of a spreadsheet does; the cap keeps a hostile span small. */
export const MAX_COLUMN_SPAN = 100;

/**
 * A table as chunk items. The head rows (or the first row, without any) name the columns and the other rows
 * become table rows. A table whose rows each start with a header cell is a list of properties and becomes
 * `Name: value` lines; a table without data rows becomes one line. `lines` is where such a block sits.
 */
export function tableRowsToItems(
  allRows: readonly TableRow[],
  lines: { startLine: number; endLine: number },
): ChunkItem[] {
  const rows = allRows.filter((row) =>
    row.cells.some((cell) => cell.text !== ''),
  );
  if (rows.length === 0) return [];
  const block = (text: string): ChunkItem[] => [
    { kind: 'block', block: { text, ...lines } },
  ];
  const texts = (row: TableRow) => row.cells.map((cell) => cell.text);

  const headRows = rows.filter((row) => row.inHead);
  if (headRows.length === 0 && rows.every(isProperty)) {
    return block(
      rows
        .map(
          (row) => `${row.cells[0].text}: ${texts(row).slice(1).join(' | ')}`,
        )
        .join('\n'),
    );
  }
  const headerRows = headRows.length > 0 ? headRows : [rows[0]];
  const data =
    headRows.length > 0 ? rows.filter((row) => !row.inHead) : rows.slice(1);
  const width = Math.max(
    ...[...headerRows, ...data].map((row) => row.cells.length),
  );
  const pad = (cells: readonly string[]) =>
    Array.from({ length: width }, (_, index) => cells[index] ?? '');
  const header = pad([]).map((_, index) =>
    headerRows
      .map((row) => row.cells[index]?.text ?? '')
      .filter((text) => text !== '')
      .join(' '),
  );
  if (data.length === 0) return block(header.filter(Boolean).join(' | '));
  return [
    {
      kind: 'table',
      header,
      rows: data.map((row) => pad(texts(row))),
      entityRows: true,
    },
  ];
}

const isProperty = (row: TableRow): boolean =>
  row.cells.length >= 2 &&
  row.cells[0].header &&
  row.cells.slice(1).every((cell) => !cell.header);
