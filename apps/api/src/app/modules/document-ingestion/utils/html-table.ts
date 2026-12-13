import type { ChunkItem } from './chunk-items';
import {
  attributeOf,
  isElement,
  isLeftOut,
  linesOf,
  type HtmlElement,
} from './html-node';
import { textOf } from './html-text';

interface Cell {
  text: string;
  header: boolean;
}

interface Row {
  cells: Cell[];
  inHead: boolean;
}

/** A column span repeats an empty cell, as a merged cell of a spreadsheet does; the cap keeps a hostile span small. */
const MAX_COLUMN_SPAN = 100;

/**
 * A table as chunk items. The head row (or the first row, without a `<thead>`) names the columns and
 * the other rows become table rows. A table whose rows each start with a header cell is a list of
 * properties and becomes `Name: value` lines; a table without data rows becomes one line. Nested tables
 * count as text of their cell.
 */
export function tableItems(table: HtmlElement): ChunkItem[] {
  const rows = rowsOf(table).filter((row) =>
    row.cells.some((cell) => cell.text !== ''),
  );
  if (rows.length === 0) return [];
  const lines = linesOf(table) ?? { startLine: 1, endLine: 1 };
  const block = (text: string): ChunkItem[] => [
    { kind: 'block', block: { text, ...lines } },
  ];
  const texts = (row: Row) => row.cells.map((cell) => cell.text);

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

const isProperty = (row: Row): boolean =>
  row.cells.length >= 2 &&
  row.cells[0].header &&
  row.cells.slice(1).every((cell) => !cell.header);

function rowsOf(table: HtmlElement): Row[] {
  const rows: Row[] = [];
  for (const child of table.childNodes) {
    if (!isElement(child) || isLeftOut(child)) continue;
    if (child.tagName === 'tr') {
      rows.push(rowOf(child, false));
    } else if (['thead', 'tbody', 'tfoot'].includes(child.tagName)) {
      for (const tr of child.childNodes) {
        if (isElement(tr) && tr.tagName === 'tr' && !isLeftOut(tr)) {
          rows.push(rowOf(tr, child.tagName === 'thead'));
        }
      }
    }
  }
  return rows;
}

function rowOf(tr: HtmlElement, inHead: boolean): Row {
  const cells: Cell[] = [];
  for (const child of tr.childNodes) {
    if (!isElement(child) || isLeftOut(child)) continue;
    if (child.tagName !== 'td' && child.tagName !== 'th') continue;
    cells.push({ text: textOf(child), header: child.tagName === 'th' });
    const span = Number.parseInt(attributeOf(child, 'colspan') ?? '1', 10);
    const extra = Math.min(Number.isNaN(span) ? 1 : span, MAX_COLUMN_SPAN) - 1;
    for (let count = 0; count < extra; count++) {
      cells.push({ text: '', header: child.tagName === 'th' });
    }
  }
  return { cells, inHead };
}
