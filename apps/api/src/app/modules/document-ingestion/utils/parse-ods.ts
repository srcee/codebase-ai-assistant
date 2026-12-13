import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { DocumentChunk } from '../types/document-chunk';
import type { ParseCaps } from '../types/parse-caps';
import type { ParseResult } from '../types/parse-result';
import { cellText } from './cell-text';
import { chunkTableRows } from './chunk-table-rows';
import { ODF_SKIPPED, readOdfContent } from './odf-package';
import { readXml } from './read-xml';
import { toTableInput, type SourceRow } from './to-table-input';

/** Excel's column limit; a row of empty repeated cells never grows past it. */
const MAX_COLUMNS = 16384;

interface OpenCell {
  parts: string[];
  repeat: number;
  attributes: Readonly<Record<string, string>>;
}

/**
 * One table per sheet, in document order, titled by the sheet name with locator `sheet`, like a workbook.
 * A cell is the text it displays; a cell without text shows its value. Repeated empty rows and cells are
 * counted for the row numbers, not stored. A spreadsheet over `caps.maxCells` non-empty cells is skipped
 * as a whole. Comments, charts, and pictures are left out; formulas are never evaluated.
 */
export function parseOds(
  bytes: Uint8Array,
  limits: ChunkLimits,
  caps: ParseCaps,
): ParseResult {
  const content = readOdfContent(bytes, caps.maxUncompressedBytes);
  if (content.kind === 'skipped') return content;

  const chunks: DocumentChunk[] = [];
  let cellsLeft = caps.maxCells;
  let sheet: { name: string; rows: SourceRow[]; rowNumber: number } | undefined;
  let row: { cells: string[]; repeat: number } | undefined;
  let cell: OpenCell | undefined;
  let tableDepth = 0;
  let skip = 0;

  const finishRow = () => {
    if (!sheet || !row) return;
    const { repeat } = row;
    const cells = row.cells;
    row = undefined;
    while (cells.length > 0 && cells[cells.length - 1] === '') cells.pop();
    const filled = cells.filter((text) => text !== '').length;
    if (filled > 0 && cellsLeft >= 0) {
      cellsLeft -= filled * repeat;
      for (let copy = 0; copy < repeat && cellsLeft >= 0; copy++) {
        sheet.rows.push({ rowNumber: sheet.rowNumber + copy + 1, cells });
      }
    }
    sheet.rowNumber += repeat;
  };

  const finishCell = () => {
    if (!row || !cell) return;
    const text = cellText(cell.parts.join(' ')) || valueOf(cell.attributes);
    for (
      let copy = 0;
      copy < cell.repeat && row.cells.length < MAX_COLUMNS;
      copy++
    ) {
      row.cells.push(text);
    }
    cell = undefined;
  };

  readXml(content.xml, {
    open: (name, attributes) => {
      if (ODF_SKIPPED.has(name) || name === 'frame') {
        skip++;
        return;
      }
      if (skip > 0) return;
      if (name === 'table') {
        tableDepth++;
        if (tableDepth === 1) {
          sheet = {
            name:
              cellText(attributes.name ?? '') || `Sheet ${chunks.length + 1}`,
            rows: [],
            rowNumber: 0,
          };
        } else skip++;
      } else if (name === 'table-row' && sheet) {
        row = {
          cells: [],
          repeat: repeatOf(attributes['number-rows-repeated']),
        };
      } else if (
        (name === 'table-cell' || name === 'covered-table-cell') &&
        row
      ) {
        cell = {
          parts: [],
          repeat: repeatOf(attributes['number-columns-repeated']),
          attributes,
        };
      } else if (name === 'p' && cell) cell.parts.push('');
    },
    close: (name) => {
      if (ODF_SKIPPED.has(name) || name === 'frame') {
        skip--;
        return;
      }
      if (name === 'table' && tableDepth > 1 && skip > 0) {
        tableDepth--;
        skip--;
        return;
      }
      if (skip > 0) return;
      if (name === 'table-cell' || name === 'covered-table-cell') finishCell();
      else if (name === 'table-row') finishRow();
      else if (name === 'table' && sheet) {
        tableDepth--;
        const table = toTableInput(sheet.rows, {
          title: sheet.name,
          tableIndex: 1,
          sheet: sheet.name,
        });
        if (table) chunks.push(...chunkTableRows(table, limits));
        sheet = undefined;
      }
    },
    text: (text) => {
      if (skip === 0 && cell && cell.parts.length > 0) {
        cell.parts[cell.parts.length - 1] += text;
      }
    },
  });
  if (cellsLeft < 0) return { kind: 'skipped', reason: 'too-many-cells' };
  return { kind: 'chunks', chunks };
}

const repeatOf = (value: string | undefined): number =>
  Math.max(Number.parseInt(value ?? '1', 10) || 1, 1);

/** The stored value of a cell that displays no text. */
function valueOf(attributes: Readonly<Record<string, string>>): string {
  const value =
    attributes['date-value'] ??
    attributes['time-value'] ??
    attributes['boolean-value'] ??
    attributes['string-value'] ??
    attributes.value ??
    '';
  return cellText(value.replace(/T00:00:00$/, ''));
}
