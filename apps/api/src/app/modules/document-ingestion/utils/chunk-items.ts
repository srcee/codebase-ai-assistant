import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { DocumentChunk } from '../types/document-chunk';
import type { ProseBlock } from '../types/prose-block';
import { chunkTableRows } from './chunk-table-rows';
import { titleOf } from './heading-path';
import { splitProseWindows } from './split-prose-windows';
import { toDocumentChunk } from './to-document-chunk';

/** What a heading-based parser finds in a document, in order. */
export type ChunkItem =
  | { kind: 'heading'; level: number; name: string }
  | { kind: 'block'; block: ProseBlock }
  | {
      kind: 'table';
      header: string[];
      rows: string[][];
      /** Also emit one chunk per row when the first column names an entity. */
      entityRows?: boolean;
    };

interface OpenHeading {
  level: number;
  name: string;
}

/** The header is row 1, so the first data row is row 2, as in a spreadsheet. */
const FIRST_DATA_ROW = 2;

/**
 * Chunks items by headings: each section's own text becomes `section` chunks titled with its heading path,
 * and a window never crosses a heading. Text before the first heading becomes `lines` chunks; tables
 * become `table_rows` chunks.
 */
export function chunkItems(
  items: readonly ChunkItem[],
  limits: ChunkLimits,
): DocumentChunk[] {
  const chunks: DocumentChunk[] = [];
  const open: OpenHeading[] = [];
  let run: ProseBlock[] = [];
  let tableIndex = 0;
  const flush = () => {
    chunks.push(...proseChunks(run, open, limits));
    run = [];
  };

  for (const item of items) {
    if (item.kind === 'block') {
      run.push(item.block);
      continue;
    }
    flush();
    if (item.kind === 'heading') {
      while (open.length > 0 && open[open.length - 1].level >= item.level) {
        open.pop();
      }
      open.push({ level: item.level, name: item.name });
    } else {
      tableIndex++;
      chunks.push(
        ...chunkTableRows(
          {
            title:
              open.length === 0
                ? null
                : titleOf(headingPathOf(open), limits.chunkMaxChars),
            tableIndex,
            header: item.header,
            rows: item.rows,
            firstRowNumber: FIRST_DATA_ROW,
            ...(item.entityRows ? { entityRows: true } : {}),
          },
          limits,
        ),
      );
    }
  }
  flush();
  return chunks;
}

function proseChunks(
  run: readonly ProseBlock[],
  open: readonly OpenHeading[],
  limits: ChunkLimits,
): DocumentChunk[] {
  if (open.length === 0) {
    return splitProseWindows(
      run,
      limits.chunkMaxChars,
      limits.chunkOverlapChars,
    ).map((window) =>
      toDocumentChunk({
        title: null,
        contentKind: 'prose',
        locator: {
          kind: 'lines',
          startLine: window.startLine,
          endLine: window.endLine,
        },
        content: window.text,
      }),
    );
  }
  const headingPath = headingPathOf(open);
  const title = titleOf(headingPath, limits.chunkMaxChars);
  const prefix = `${title}\n\n`;
  return splitProseWindows(
    run,
    limits.chunkMaxChars - prefix.length,
    limits.chunkOverlapChars,
  ).map((window) =>
    toDocumentChunk({
      title,
      contentKind: 'prose',
      locator: { kind: 'section', headingPath },
      content: `${prefix}${window.text}`,
    }),
  );
}

const headingPathOf = (open: readonly OpenHeading[]): string[] =>
  open.map((heading) => heading.name);
