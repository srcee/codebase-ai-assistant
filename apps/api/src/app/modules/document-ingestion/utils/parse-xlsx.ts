import { posix } from 'node:path';
import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { ParseCaps } from '../types/parse-caps';
import type { ParseResult } from '../types/parse-result';
import { cellText } from './cell-text';
import { chunkTableRows } from './chunk-table-rows';
import { isDateFormat, serialToIso } from './excel-dates';
import { readXml } from './read-xml';
import { readZipEntries } from './read-zip-entries';
import { toTableInput, type SourceRow } from './to-table-input';

const DEFAULT_WORKBOOK = 'xl/workbook.xml';
const OFFICE_DOCUMENT = /\/officeDocument$/;
const WORKSHEET = /\/worksheet$/;
/** Package parts a workbook needs; drawings, media, pivot caches and the like are never inflated. */
const WANTED_PART =
  /^(_rels\/\.rels|xl\/[^/]+\.xml|xl\/_rels\/[^/]+\.rels|xl\/worksheets\/[^/]+\.xml)$/i;

interface SheetRef {
  name: string;
  hidden: boolean;
  part: string;
}

interface Workbook {
  date1904: boolean;
  sheets: SheetRef[];
}

/**
 * One table per worksheet, in workbook order, with the sheet name as title and locator `sheet`. Formula
 * cells use the value Excel cached; formulas and macros are never evaluated. Hidden sheets are indexed and
 * marked in the title. A workbook over `caps.maxCells` non-empty cells is skipped as a whole.
 */
export function parseXlsx(
  bytes: Uint8Array,
  limits: ChunkLimits,
  caps: ParseCaps,
): ParseResult {
  const zip = readZipEntries(
    bytes,
    (name) => WANTED_PART.test(name),
    caps.maxUncompressedBytes,
  );
  if (zip.kind === 'too-large') {
    return { kind: 'skipped', reason: 'archive-too-large' };
  }
  const part = (name: string) => zip.entries.get(name);
  const workbookPath = officeDocumentPath(part('_rels/.rels'));
  const workbookXml = part(workbookPath);
  if (!workbookXml) throw new Error('Workbook part missing');

  const workbook = readWorkbook(
    workbookXml,
    part(relsPathOf(workbookPath)),
    posix.dirname(workbookPath),
  );
  const strings = readSharedStrings(
    part(`${posix.dirname(workbookPath)}/sharedStrings.xml`),
  );
  const dateStyles = readDateStyles(
    part(`${posix.dirname(workbookPath)}/styles.xml`),
  );

  let cellsLeft = caps.maxCells;
  const chunks = [];
  for (const sheet of workbook.sheets) {
    const xml = part(sheet.part);
    if (!xml) continue;
    const rows = readSheetRows(xml, (raw, type, style) =>
      cellValue(raw, type, style, strings, dateStyles, workbook.date1904),
    );
    for (const row of rows) {
      cellsLeft -= row.cells.filter((cell) => cell !== '').length;
    }
    if (cellsLeft < 0) return { kind: 'skipped', reason: 'too-many-cells' };
    const table = toTableInput(rows, {
      title: sheet.hidden ? `${sheet.name} (hidden)` : sheet.name,
      tableIndex: 1,
      sheet: sheet.name,
    });
    if (table) chunks.push(...chunkTableRows(table, limits));
  }
  return { kind: 'chunks', chunks };
}

function officeDocumentPath(rels: Uint8Array | undefined): string {
  if (!rels) return DEFAULT_WORKBOOK;
  let target: string | undefined;
  readXml(rels, {
    open: (name, attributes) => {
      if (
        name === 'Relationship' &&
        OFFICE_DOCUMENT.test(attributes.Type ?? '') &&
        target === undefined
      ) {
        target = attributes.Target;
      }
    },
  });
  return target === undefined ? DEFAULT_WORKBOOK : resolvePart('', target);
}

function readWorkbook(
  xml: Uint8Array,
  rels: Uint8Array | undefined,
  baseDir: string,
): Workbook {
  const targets = new Map<string, string>();
  if (rels) {
    readXml(rels, {
      open: (name, attributes) => {
        if (
          name === 'Relationship' &&
          WORKSHEET.test(attributes.Type ?? '') &&
          attributes.Id &&
          attributes.Target
        ) {
          targets.set(attributes.Id, resolvePart(baseDir, attributes.Target));
        }
      },
    });
  }
  const workbook: Workbook = { date1904: false, sheets: [] };
  readXml(xml, {
    open: (name, attributes) => {
      if (name === 'workbookPr') {
        workbook.date1904 = ['1', 'true'].includes(attributes.date1904 ?? '');
      } else if (name === 'sheet') {
        // `r:id` arrives as the local name `id`; chart sheets have no worksheet target and are left out.
        const part = targets.get(attributes.id ?? '');
        if (part === undefined) return;
        workbook.sheets.push({
          name:
            cellText(attributes.name ?? '') ||
            `Sheet ${workbook.sheets.length + 1}`,
          hidden:
            attributes.state === 'hidden' || attributes.state === 'veryHidden',
          part,
        });
      }
    },
  });
  return workbook;
}

/** Rich-text runs are joined; phonetic guides (`rPh`) are left out. */
function readSharedStrings(xml: Uint8Array | undefined): string[] {
  const strings: string[] = [];
  if (!xml) return strings;
  let current: string | undefined;
  let inText = false;
  let phonetic = 0;
  readXml(xml, {
    open: (name) => {
      if (name === 'si') current = '';
      else if (name === 'rPh') phonetic++;
      else if (name === 't') inText = true;
    },
    close: (name) => {
      if (name === 'si') {
        strings.push(current ?? '');
        current = undefined;
      } else if (name === 'rPh') phonetic--;
      else if (name === 't') inText = false;
    },
    text: (text) => {
      if (inText && phonetic === 0 && current !== undefined) current += text;
    },
  });
  return strings;
}

/** Index of each `cellXfs` style that formats its number as a date. */
function readDateStyles(xml: Uint8Array | undefined): boolean[] {
  const styles: boolean[] = [];
  if (!xml) return styles;
  const customFormats = new Map<number, string>();
  let inCellXfs = false;
  readXml(xml, {
    open: (name, attributes) => {
      if (name === 'numFmt') {
        customFormats.set(
          Number(attributes.numFmtId),
          attributes.formatCode ?? '',
        );
      } else if (name === 'cellXfs') inCellXfs = true;
      else if (name === 'xf' && inCellXfs) {
        const id = Number(attributes.numFmtId ?? 0);
        styles.push(isDateFormat(id, customFormats.get(id)));
      }
    },
    close: (name) => {
      if (name === 'cellXfs') inCellXfs = false;
    },
  });
  return styles;
}

type CellReader = (
  raw: string,
  type: string | undefined,
  style: number,
) => string;

/** Rows in sheet order with their 1-based row numbers; cells are placed by their column letters. */
function readSheetRows(xml: Uint8Array, value: CellReader): SourceRow[] {
  const rows: SourceRow[] = [];
  let row: { rowNumber: number; cells: string[] } | undefined;
  let cell:
    | { column: number; type?: string; style: number; raw: string }
    | undefined;
  let capture = false;
  let phonetic = 0;
  let lastColumn = -1;
  readXml(xml, {
    open: (name, attributes) => {
      if (name === 'row') {
        const previous = rows.at(-1)?.rowNumber ?? 0;
        row = { rowNumber: Number(attributes.r) || previous + 1, cells: [] };
        lastColumn = -1;
      } else if (name === 'c' && row) {
        const column = columnIndex(attributes.r) ?? lastColumn + 1;
        lastColumn = column;
        cell = {
          column,
          type: attributes.t,
          style: Number(attributes.s ?? 0),
          raw: '',
        };
      } else if (name === 'rPh') phonetic++;
      else if (cell && (name === 'v' || name === 't')) capture = true;
    },
    close: (name) => {
      if (name === 'rPh') phonetic--;
      else if (name === 'v' || name === 't') capture = false;
      else if (name === 'c' && row && cell) {
        row.cells[cell.column] = cellText(
          value(cell.raw, cell.type, cell.style),
        );
        cell = undefined;
      } else if (name === 'row' && row) {
        rows.push({
          rowNumber: row.rowNumber,
          cells: Array.from(row.cells, (text) => text ?? ''),
        });
        row = undefined;
      }
    },
    text: (text) => {
      if (capture && phonetic === 0 && cell) cell.raw += text;
    },
  });
  return rows;
}

function cellValue(
  raw: string,
  type: string | undefined,
  style: number,
  strings: readonly string[],
  dateStyles: readonly boolean[],
  date1904: boolean,
): string {
  switch (type) {
    case 's':
      return strings[Number(raw)] ?? '';
    case 'b':
      return raw === '1' ? 'TRUE' : raw === '' ? '' : 'FALSE';
    case 'inlineStr':
    case 'str':
    case 'e':
    case 'd':
      return raw;
    default: {
      if (raw === '') return '';
      const number = Number(raw);
      if (!Number.isFinite(number)) return raw;
      if (dateStyles[style] && number >= 0)
        return serialToIso(number, date1904);
      // Drops binary floating-point noise such as 0.30000000000000004.
      return String(Number(number.toPrecision(15)));
    }
  }
}

/** 0-based column of a reference such as `AB12`; undefined when there is none. */
function columnIndex(reference: string | undefined): number | undefined {
  const letters = /^([A-Z]+)\d*$/i.exec(reference ?? '')?.[1];
  if (!letters) return undefined;
  let index = 0;
  for (const letter of letters.toUpperCase()) {
    index = index * 26 + (letter.charCodeAt(0) - 64);
  }
  return index - 1;
}

function relsPathOf(partPath: string): string {
  return posix.join(
    posix.dirname(partPath),
    '_rels',
    `${posix.basename(partPath)}.rels`,
  );
}

/** Targets are relative to the source part's folder, or absolute from the package root. */
function resolvePart(baseDir: string, target: string): string {
  const joined = target.startsWith('/')
    ? target.slice(1)
    : posix.join(baseDir, target);
  return posix.normalize(joined).replace(/^(\.\.\/)+/, '');
}
