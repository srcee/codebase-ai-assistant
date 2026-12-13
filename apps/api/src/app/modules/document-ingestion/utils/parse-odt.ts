import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { ParseCaps } from '../types/parse-caps';
import type { ParseResult } from '../types/parse-result';
import { chunkItems, type ChunkItem } from './chunk-items';
import { headingName } from './heading-path';
import { collapseText } from './html-text';
import { inlineCharacters, ODF_SKIPPED, readOdfContent } from './odf-package';
import { readXml } from './read-xml';
import { tableRowsToItems, type TableRow } from './table-rows-to-items';

const INDENT = '  ';
/** Text boxes and pictures are frames; their text is not text of the page flow. */
const FRAME = 'frame';

interface Cell {
  parts: string[];
  covered: boolean;
}

interface Table {
  rows: TableRow[];
  row?: TableRow;
  cell?: Cell;
  inHead: boolean;
}

interface OpenList {
  lines: string[];
  startLine: number;
  endLine: number;
}

interface Paragraph {
  parts: string[];
  /** Heading level; 0 for a paragraph in the Title style. */
  level?: number;
}

/**
 * Chunks a text document (`.odt`) by its headings, like Markdown, with lists kept whole and tables as table
 * rows. Comments, footnotes, tracked-change records (which hold the deleted text), frames, hidden text, and
 * generated indexes are left out; inserted text is text. Blocks cite paragraph numbers as `lines`.
 */
export function parseOdt(
  bytes: Uint8Array,
  limits: ChunkLimits,
  caps: ParseCaps,
): ParseResult {
  const content = readOdfContent(bytes, caps.maxUncompressedBytes);
  if (content.kind === 'skipped') return content;
  return {
    kind: 'chunks',
    chunks: chunkItems(odtItems(content.xml), limits),
  };
}

function odtItems(xml: Uint8Array): ChunkItem[] {
  const items: ChunkItem[] = [];
  const tables: Table[] = [];
  const listKinds = new Map<string, 'bullet' | 'number'>();
  const listStyles: (string | undefined)[] = [];
  const counters: number[] = [];
  let styleName: string | undefined;
  let paragraph: Paragraph | undefined;
  let list: OpenList | undefined;
  let marker: string | undefined;
  let skip = 0;
  const hiddenSections: boolean[] = [];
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
    if (lines.length === 0) return;

    if (current.level !== undefined) {
      flushList();
      marker = undefined;
      items.push({
        kind: 'heading',
        level: current.level,
        name: headingName(lines.join(' ')),
      });
    } else if (listStyles.length > 0) {
      list ??= { lines: [], startLine: ordinal, endLine: ordinal };
      const indent = INDENT.repeat(listStyles.length - 1);
      list.lines.push(
        `${indent}${marker ?? INDENT}${marker ? ' ' : ''}${lines.join(' ')}`,
      );
      list.endLine = ordinal;
      marker = undefined;
    } else {
      flushList();
      items.push({
        kind: 'block',
        block: { text: lines.join('\n'), startLine: ordinal, endLine: ordinal },
      });
    }
  };

  const finishCell = (table: Table) => {
    const { cell, row } = table;
    table.cell = undefined;
    if (!cell || !row) return;
    row.cells.push({
      text: cell.covered ? '' : collapseText(cell.parts.join(' ')),
      header: false,
    });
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
      if (ODF_SKIPPED.has(name) || name === FRAME) {
        skip++;
        return;
      }
      if (name === 'section') {
        const hidden = attributes.display === 'none';
        hiddenSections.push(hidden);
        if (hidden) skip++;
        return;
      }
      // Automatic list styles come before the body, so one pass sees them first.
      if (name === 'list-style') styleName = attributes.name;
      else if (name === 'list-level-style-number' && styleName) {
        listKinds.set(`${styleName}:${attributes.level}`, 'number');
      } else if (
        (name === 'list-level-style-bullet' ||
          name === 'list-level-style-image') &&
        styleName
      ) {
        listKinds.set(`${styleName}:${attributes.level}`, 'bullet');
      }
      if (skip > 0) return;

      const table = tables[tables.length - 1];
      if (name === 'h') {
        paragraph = {
          parts: [],
          level: Math.max(Number(attributes['outline-level']) || 1, 1),
        };
      } else if (name === 'p') {
        paragraph = {
          parts: [],
          level: attributes['style-name'] === 'Title' ? 0 : undefined,
        };
      } else if (paragraph) {
        const characters = inlineCharacters(name, attributes);
        if (characters !== undefined) paragraph.parts.push(characters);
      } else if (name === 'list') {
        listStyles.push(
          attributes['style-name'] ?? listStyles[listStyles.length - 1],
        );
        counters.length = listStyles.length;
      } else if (name === 'list-item' && listStyles.length > 0) {
        const depth = listStyles.length;
        counters[depth - 1] = (counters[depth - 1] ?? 0) + 1;
        counters.length = depth;
        const kind = listKinds.get(`${listStyles[depth - 1]}:${depth}`);
        marker = kind === 'number' ? `${counters[depth - 1]}.` : '-';
      } else if (name === 'table') {
        tables.push({ rows: [], inHead: false });
      } else if (name === 'table-header-rows' && table) {
        table.inHead = true;
      } else if (name === 'table-row' && table) {
        table.row = { cells: [], inHead: table.inHead };
      } else if (
        (name === 'table-cell' || name === 'covered-table-cell') &&
        table
      ) {
        table.cell = { parts: [], covered: name === 'covered-table-cell' };
      }
    },
    close: (name) => {
      if (ODF_SKIPPED.has(name) || name === FRAME) {
        skip--;
        return;
      }
      if (name === 'section') {
        if (hiddenSections.pop()) skip--;
        return;
      }
      if (name === 'list-style') styleName = undefined;
      if (skip > 0) return;

      const table = tables[tables.length - 1];
      if (name === 'h' || name === 'p') finishParagraph();
      else if (name === 'list') {
        listStyles.pop();
        counters.length = listStyles.length;
        if (listStyles.length === 0) flushList();
      } else if (name === 'table-header-rows' && table) {
        table.inHead = false;
      } else if (
        (name === 'table-cell' || name === 'covered-table-cell') &&
        table
      ) {
        finishCell(table);
      } else if (name === 'table-row' && table?.row) {
        table.rows.push(table.row);
        table.row = undefined;
      } else if (name === 'table') finishTable();
    },
    text: (text) => {
      if (skip === 0) paragraph?.parts.push(text);
    },
  });
  flushList();
  return items;
}
