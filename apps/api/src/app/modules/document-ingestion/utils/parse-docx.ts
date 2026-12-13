import { posix } from 'node:path';
import type { ChunkLimits } from '../../ingestion/types/line-range';
import type { ParseCaps } from '../types/parse-caps';
import type { ParseResult } from '../types/parse-result';
import { chunkItems } from './chunk-items';
import { readNumbering } from './docx-numbering';
import { docxItems } from './docx-body';
import { readStyles } from './docx-styles';
import { officeDocumentPath } from './ooxml-package';
import { readZipEntries } from './read-zip-entries';

const DEFAULT_DOCUMENT = 'word/document.xml';
/** Only the body, the styles, and the numbering are inflated; comments, notes, headers, footers, and media never are. */
const WANTED_PART =
  /^(_rels\/\.rels|word\/(document\d*|styles|numbering)\.xml)$/i;
/** A password-protected Word file is an OLE container that holds the encrypted package, not a zip archive. */
const OLE_SIGNATURE = [0xd0, 0xcf, 0x11, 0xe0];

/**
 * Chunks a Word document (`.docx`, `.docm`, `.dotx`) by its headings, like Markdown, with tables as table
 * rows. Macros are never read or run. A password-protected file is skipped as `encrypted`, and one whose
 * parts would inflate past `caps.maxUncompressedBytes` as `archive-too-large`; a file that is not a Word
 * package throws, so it fails as parse_failed.
 */
export function parseDocx(
  bytes: Uint8Array,
  limits: ChunkLimits,
  caps: ParseCaps,
): ParseResult {
  if (OLE_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    return { kind: 'skipped', reason: 'encrypted' };
  }
  const zip = readZipEntries(
    bytes,
    (name) => WANTED_PART.test(name),
    caps.maxUncompressedBytes,
  );
  if (zip.kind === 'too-large') {
    return { kind: 'skipped', reason: 'archive-too-large' };
  }
  const part = (name: string) => zip.entries.get(name);
  const documentPath = officeDocumentPath(
    part('_rels/.rels'),
    DEFAULT_DOCUMENT,
  );
  const document = part(documentPath);
  if (!document) throw new Error('Document part missing');

  const folder = posix.dirname(documentPath);
  const items = docxItems(
    document,
    readStyles(part(`${folder}/styles.xml`)),
    readNumbering(part(`${folder}/numbering.xml`)),
  );
  return { kind: 'chunks', chunks: chunkItems(items, limits) };
}
