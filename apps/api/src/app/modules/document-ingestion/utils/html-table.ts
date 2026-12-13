import type { ChunkItem } from './chunk-items';
import {
  attributeOf,
  isElement,
  isLeftOut,
  linesOf,
  type HtmlElement,
} from './html-node';
import { textOf } from './html-text';
import {
  MAX_COLUMN_SPAN,
  tableRowsToItems,
  type TableCell,
  type TableRow,
} from './table-rows-to-items';

/**
 * A table as chunk items; see `tableRowsToItems`. Nested tables count as text of their cell.
 */
export function tableItems(table: HtmlElement): ChunkItem[] {
  return tableRowsToItems(
    rowsOf(table),
    linesOf(table) ?? { startLine: 1, endLine: 1 },
  );
}

function rowsOf(table: HtmlElement): TableRow[] {
  const rows: TableRow[] = [];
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

function rowOf(tr: HtmlElement, inHead: boolean): TableRow {
  const cells: TableCell[] = [];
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
