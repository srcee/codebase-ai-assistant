import type { ChunkItem } from './chunk-items';
import type { DocxNumbering } from './docx-numbering';
import { inherited, type DocxStyles } from './docx-styles';
import { headingName } from './heading-path';
import { collapseText } from './html-text';
import { readXml } from './read-xml';
import {
  MAX_COLUMN_SPAN,
  tableRowsToItems,
  type TableRow,
} from './table-rows-to-items';

/**
 * Content that is not text of the document: drawings and embedded objects (also their text boxes), tracked
 * deletions, field codes, the fallback copy of alternate content, and the records of earlier formatting.
 */
const SKIPPED: ReadonlySet<string> = new Set([
  'drawing',
  'pict',
  'object',
  'del',
  'moveFrom',
  'instrText',
  'Fallback',
  'pPrChange',
  'rPrChange',
  'sectPrChange',
  'tblPrChange',
  'trPrChange',
  'tcPrChange',
]);

/** Paragraphs of a generated table of contents repeat the headings. */
const CONTENTS_STYLE = /^(toc\d*|tocheading|tableofcontents)$/i;
const HIDDEN_OFF = new Set(['0', 'false', 'off']);
const INDENT = '  ';

interface Paragraph {
  parts: string[];
  styleId?: string;
  outline?: number;
  numId?: string;
  ilvl?: number;
}

interface Cell {
  parts: string[];
  span: number;
  continued: boolean;
}

interface Table {
  rows: TableRow[];
  row?: TableRow;
  cell?: Cell;
}

interface OpenList {
  lines: string[];
  counters: number[];
  startLine: number;
  endLine: number;
}

/**
 * Reads the body of a Word document in order: headings from heading styles and outline levels, list items,
 * text blocks, and tables. Deleted text, hidden runs, drawings, field codes, and a generated table of
 * contents are left out; inserted text counts as text. Comments, headers, footers, and notes are other
 * parts and are never read. Blocks cite paragraph numbers, because a Word file has no lines.
 */
export function docxItems(
  xml: Uint8Array,
  styles: DocxStyles,
  numbering: DocxNumbering,
): ChunkItem[] {
  const items: ChunkItem[] = [];
  const tables: Table[] = [];
  let paragraph: Paragraph | undefined;
  let list: OpenList | undefined;
  let skip = 0;
  let inText = false;
  let inRun = false;
  let hiddenRun = false;
  let ordinal = 0;

  const flushList = () => {
    if (list) {
      items.push({
        kind: 'block',
        block: {
          text: list.lines.join('\n'),
          startLine: list.startLine,
          endLine: list.endLine,
        },
      });
    }
    list = undefined;
  };

  const addListItem = (text: string, current: Paragraph) => {
    const level = current.ilvl ?? 0;
    const kind = numbering.get(`${current.numId}:${level}`) ?? 'bullet';
    list ??= { lines: [], counters: [], startLine: ordinal, endLine: ordinal };
    list.counters.length = Math.min(list.counters.length, level + 1);
    list.counters[level] = (list.counters[level] ?? 0) + 1;
    const marker = kind === 'number' ? `${list.counters[level]}.` : '-';
    list.lines.push(`${INDENT.repeat(level)}${marker} ${text}`);
    list.endLine = ordinal;
  };

  const finishParagraph = () => {
    const current = paragraph;
    paragraph = undefined;
    if (!current) return;
    const lines = current.parts
      .join('')
      .replace(/\t/g, ' ')
      .split('\n')
      .map(collapseText)
      .filter((line) => line !== '');
    const table = tables[tables.length - 1];
    if (table) {
      if (lines.length > 0) table.cell?.parts.push(lines.join(' '));
      return;
    }
    ordinal++;
    if (lines.length === 0 || CONTENTS_STYLE.test(current.styleId ?? '')) {
      return;
    }

    const level =
      current.outline === undefined
        ? inherited(styles, current.styleId, 'level')
        : current.outline <= 8
          ? current.outline + 1
          : undefined;
    if (level !== undefined) {
      flushList();
      items.push({
        kind: 'heading',
        level,
        name: headingName(lines.join(' ')),
      });
      return;
    }
    current.numId ??= inherited(styles, current.styleId, 'numId');
    current.ilvl ??= inherited(styles, current.styleId, 'ilvl');
    if (current.numId !== undefined && current.numId !== '0') {
      addListItem(lines.join(' '), current);
      return;
    }
    flushList();
    items.push({
      kind: 'block',
      block: { text: lines.join('\n'), startLine: ordinal, endLine: ordinal },
    });
  };

  const finishCell = (table: Table) => {
    const { cell, row } = table;
    table.cell = undefined;
    if (!cell || !row) return;
    const span = Number.isFinite(cell.span) ? cell.span : 1;
    row.cells.push({
      text: cell.continued ? '' : collapseText(cell.parts.join(' ')),
      header: false,
    });
    for (let extra = 1; extra < Math.min(span, MAX_COLUMN_SPAN); extra++) {
      row.cells.push({ text: '', header: false });
    }
  };

  const finishTable = () => {
    const table = tables.pop();
    if (!table) return;
    const parent = tables[tables.length - 1];
    if (parent) {
      const text = table.rows
        .flatMap((row) => row.cells.map((cell) => cell.text))
        .filter((cell) => cell !== '')
        .join(' ');
      if (text) parent.cell?.parts.push(text);
      return;
    }
    flushList();
    const line = Math.max(ordinal, 1);
    items.push(
      ...tableRowsToItems(table.rows, { startLine: line, endLine: line }),
    );
  };

  readXml(xml, {
    open: (name, attributes) => {
      if (SKIPPED.has(name)) {
        skip++;
        return;
      }
      if (skip > 0) return;
      const table = tables[tables.length - 1];
      switch (name) {
        case 'p':
          paragraph = { parts: [] };
          break;
        case 'pStyle':
          if (paragraph) paragraph.styleId = attributes.val;
          break;
        case 'outlineLvl':
          if (paragraph) paragraph.outline = Number(attributes.val);
          break;
        case 'ilvl':
          if (paragraph) paragraph.ilvl = Number(attributes.val) || 0;
          break;
        case 'numId':
          if (paragraph) paragraph.numId = attributes.val;
          break;
        case 'r':
          hiddenRun = false;
          inRun = true;
          break;
        case 'vanish':
          hiddenRun = !HIDDEN_OFF.has(attributes.val ?? '');
          break;
        case 't':
          inText = true;
          break;
        case 'tab':
        case 'noBreakHyphen':
        case 'br':
        case 'cr':
          if (paragraph && inRun && !hiddenRun) {
            const isBreak = name === 'br' || name === 'cr';
            const pageBreak =
              attributes.type === 'page' || attributes.type === 'column';
            paragraph.parts.push(
              name === 'tab'
                ? '\t'
                : name === 'noBreakHyphen'
                  ? '-'
                  : isBreak && !pageBreak
                    ? '\n'
                    : ' ',
            );
          }
          break;
        case 'tbl':
          tables.push({ rows: [] });
          break;
        case 'tr':
          if (table) table.row = { cells: [], inHead: false };
          break;
        case 'tblHeader':
          if (table?.row) {
            table.row.inHead = !HIDDEN_OFF.has(attributes.val ?? '');
          }
          break;
        case 'tc':
          if (table) table.cell = { parts: [], span: 1, continued: false };
          break;
        case 'gridSpan':
          if (table?.cell) table.cell.span = Number(attributes.val);
          break;
        case 'vMerge':
          if (table?.cell) {
            table.cell.continued =
              attributes.val === undefined || attributes.val === 'continue';
          }
          break;
      }
    },
    close: (name) => {
      if (SKIPPED.has(name)) {
        skip--;
        return;
      }
      if (skip > 0) return;
      const table = tables[tables.length - 1];
      if (name === 't') inText = false;
      else if (name === 'r') inRun = false;
      else if (name === 'p') finishParagraph();
      else if (name === 'tc' && table) finishCell(table);
      else if (name === 'tr' && table?.row) {
        table.rows.push(table.row);
        table.row = undefined;
      } else if (name === 'tbl') finishTable();
    },
    text: (text) => {
      if (skip === 0 && inText && !hiddenRun) paragraph?.parts.push(text);
    },
  });
  flushList();
  return items;
}
