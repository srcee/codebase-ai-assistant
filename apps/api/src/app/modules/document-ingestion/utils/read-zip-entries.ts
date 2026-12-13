import { unzipSync } from 'fflate';
import {
  ARCHIVE_MAX_ENTRIES,
  ZIP_SIGNATURE,
} from '../constants/archive-limits';

export type ZipEntries =
  | { kind: 'entries'; entries: ReadonlyMap<string, Uint8Array> }
  | { kind: 'too-large' };

/**
 * Inflates only the entries `wanted` selects, in memory. The declared uncompressed sizes of those entries
 * must stay within `maxUncompressedBytes` and the archive within ARCHIVE_MAX_ENTRIES; output never grows
 * past the declared size. Throws on bytes that are not a zip archive, so the file fails as parse_failed.
 */
export function readZipEntries(
  bytes: Uint8Array,
  wanted: (name: string) => boolean,
  maxUncompressedBytes: number,
): ZipEntries {
  if (!ZIP_SIGNATURE.every((byte, index) => bytes[index] === byte)) {
    throw new Error('Not a zip archive');
  }
  let entries = 0;
  let total = 0;
  let overLimit = false;
  const files = unzipSync(bytes, {
    filter: (file) => {
      entries++;
      if (overLimit || !wanted(file.name)) return false;
      total += file.originalSize;
      overLimit = entries > ARCHIVE_MAX_ENTRIES || total > maxUncompressedBytes;
      return !overLimit;
    },
  });
  if (overLimit || entries > ARCHIVE_MAX_ENTRIES) return { kind: 'too-large' };
  return { kind: 'entries', entries: new Map(Object.entries(files)) };
}
