import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { DocumentChunk } from '../types/document-chunk';
import type { ProseBlock } from '../types/prose-block';
import { looksLikeEntityColumn } from './looks-like-entity-column';
import { splitProseWindows } from './split-prose-windows';
import { toDocumentChunk } from './to-document-chunk';
import { truncate } from './truncate';

const MAX_COLUMN_CHARS = 200;

export interface TableInput {
  /** Heading path of the section or the sheet name holding the table, or null outside any section. */
  title: string | null;
  /** 1-based position of the table in its document (or in its sheet). */
  tableIndex: number;
  /** Worksheet name for spreadsheet tables; stored on the locator. */
  sheet?: string;
  header: readonly string[];
  rows: readonly (readonly string[])[];
  /** Row number of the first data row; the header row is row 1. */
  firstRowNumber: number;
  /** Source row number of each row, when rows are not contiguous (empty rows of a sheet are left out). */
  rowNumbers?: readonly number[];
  /** Also emit one chunk per row titled by its first cell when the first column names an entity. */
  entityRows?: boolean;
}

/**
 * Renders each row as `Header: value` lines so every chunk carries the column names, and packs rows into
 * chunks of at most `chunkMaxChars`; a row that does not fit alone is split across chunks.
 */
export function chunkTableRows(
  table: TableInput,
  limits: ChunkLimits,
): DocumentChunk[] {
  const columns = table.header.map(
    (name, index) =>
      truncate(name.trim(), MAX_COLUMN_CHARS) || `Column ${index + 1}`,
  );
  const blocks: ProseBlock[] = table.rows.map((row, index) => {
    const rowNumber = table.rowNumbers?.[index] ?? table.firstRowNumber + index;
    return {
      text: columns
        .map((column, position) => `${column}: ${(row[position] ?? '').trim()}`)
        .join('\n'),
      startLine: rowNumber,
      endLine: rowNumber,
    };
  });
  const toChunks = (
    title: string | null,
    rowBlocks: readonly ProseBlock[],
  ): DocumentChunk[] => {
    const prefix = title === null ? '' : `${title}\n\n`;
    return splitProseWindows(
      rowBlocks,
      limits.chunkMaxChars - prefix.length,
      0,
    ).map((window) =>
      toDocumentChunk({
        title,
        contentKind: 'table_rows',
        locator: {
          kind: 'table_rows',
          ...(table.sheet === undefined ? {} : { sheet: table.sheet }),
          tableIndex: table.tableIndex,
          rowStart: window.startLine,
          rowEnd: window.endLine,
          columns,
        },
        content: `${prefix}${window.text}`,
      }),
    );
  };

  const groups = toChunks(table.title, blocks);
  if (!table.entityRows || !looksLikeEntityColumn(table.header, table.rows)) {
    return groups;
  }
  // Rows of yes/no matrices embed poorly inside a group (decision 0014), so each entity also gets its own chunk.
  const alone = new Set(
    groups.flatMap(({ locator }) =>
      locator.kind === 'table_rows' && locator.rowStart === locator.rowEnd
        ? [locator.rowStart]
        : [],
    ),
  );
  const entities = blocks.flatMap((block, index) => {
    if (alone.has(block.startLine)) return [];
    const key = truncate((table.rows[index][0] ?? '').trim(), MAX_COLUMN_CHARS);
    const title = table.title === null ? key : `${table.title} > ${key}`;
    return toChunks(truncate(title, Math.floor(limits.chunkMaxChars / 4)), [
      block,
    ]);
  });
  return [...groups, ...entities];
}
