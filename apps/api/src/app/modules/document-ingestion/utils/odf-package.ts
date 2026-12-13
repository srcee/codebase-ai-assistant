import type { ParseResult } from '../types/parse-result';
import { readXml } from './read-xml';
import { readZipEntries } from './read-zip-entries';

type Skipped = Extract<ParseResult, { kind: 'skipped' }>;

/** Only the content and the manifest are inflated; styles, thumbnails, pictures, and embedded objects never are. */
const WANTED_PART = /^(content\.xml|META-INF\/manifest\.xml)$/;

/**
 * The `content.xml` of an OpenDocument file. A file whose manifest lists encrypted parts is skipped as
 * `encrypted` and one whose parts would inflate past `maxUncompressedBytes` as `archive-too-large`;
 * bytes that are not an OpenDocument package throw.
 */
export function readOdfContent(
  bytes: Uint8Array,
  maxUncompressedBytes: number,
): { kind: 'content'; xml: Uint8Array } | Skipped {
  const zip = readZipEntries(
    bytes,
    (name) => WANTED_PART.test(name),
    maxUncompressedBytes,
  );
  if (zip.kind === 'too-large') {
    return { kind: 'skipped', reason: 'archive-too-large' };
  }
  const manifest = zip.entries.get('META-INF/manifest.xml');
  if (manifest && isEncrypted(manifest)) {
    return { kind: 'skipped', reason: 'encrypted' };
  }
  const xml = zip.entries.get('content.xml');
  if (!xml) throw new Error('Content part missing');
  return { kind: 'content', xml };
}

function isEncrypted(manifest: Uint8Array): boolean {
  let encrypted = false;
  readXml(manifest, {
    open: (name) => {
      if (name === 'encryption-data') encrypted = true;
    },
  });
  return encrypted;
}

/** The characters an inline element stands for: spaces, a tab, or a line break. Other elements contribute only their text. */
export function inlineCharacters(
  name: string,
  attributes: Readonly<Record<string, string>>,
): string | undefined {
  if (name === 's')
    return ' '.repeat(Math.min(Number(attributes.c) || 1, 1000));
  if (name === 'tab') return '\t';
  if (name === 'line-break') return '\n';
  return undefined;
}

/** Content that is not text of the document: comments, notes, tracked-change records, generated indexes, and hidden text. */
export const ODF_SKIPPED: ReadonlySet<string> = new Set([
  'annotation',
  'note',
  'tracked-changes',
  'table-of-content',
  'alphabetical-index',
  'bibliography',
  'user-index',
  'object-index',
  'illustration-index',
  'table-index',
  'hidden-paragraph',
  'hidden-text',
]);
