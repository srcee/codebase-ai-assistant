import { containsSecret } from '../../ingestion/utils/contains-secret';
import type { DocumentChunk } from '../types/document-chunk';

/** Column names are cut at 200 characters by the table chunker, so the prefix of a `Header: value` line is too. */
const HEADER_PREFIX = /^[^\n]{0,200}?: /gm;

/**
 * Scans chunk text the way the secret patterns expect a file to look: table rows are rendered as
 * `Header: value`, so each value is also scanned at the start of its own line (`TOKEN=…`).
 */
export function containsSecretInChunks(
  chunks: readonly DocumentChunk[],
): boolean {
  return chunks.some(
    (chunk) =>
      containsSecret(chunk.content) ||
      (chunk.contentKind === 'table_rows' &&
        containsSecret(chunk.content.replace(HEADER_PREFIX, ''))),
  );
}
