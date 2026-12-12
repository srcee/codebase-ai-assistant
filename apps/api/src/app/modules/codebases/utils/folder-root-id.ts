import { createHash } from 'node:crypto';

/** Opaque and stable per canonical path, so the browser never sees the path itself. */
export function folderRootId(canonicalPath: string): string {
  return createHash('sha256').update(canonicalPath).digest('hex').slice(0, 16);
}
