import type { SourceKind } from '@codebase-ai/contracts';
import type { UploadCandidate } from '../api/upload-files';

/** Folders the server skips as well: version control, dependencies, and build output. */
export const SKIPPED_FOLDERS: ReadonlySet<string> = new Set([
  '.git',
  '.svn',
  '.hg',
  'node_modules',
  'bower_components',
  'vendor',
  'dist',
  'build',
  'out',
  'coverage',
  '.nx',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  '.gradle',
  '.idea',
  '__pycache__',
  '.venv',
  'venv',
]);

export type ClientSkipReason = 'excluded-folder' | 'too-large';

export interface ClientSkip {
  path: string;
  reason: ClientSkipReason;
}

export interface FilteredUpload {
  send: UploadCandidate[];
  skipped: ClientSkip[];
}

/** Leaves out what the server would skip anyway, so a large folder is not sent for nothing. Only code is filtered by folder. */
export function filterUpload(
  candidates: readonly UploadCandidate[],
  kind: SourceKind,
  limits: { maxDocumentBytes: number; maxCodeFileBytes: number },
): FilteredUpload {
  const maxBytes =
    kind === 'code_repository'
      ? limits.maxCodeFileBytes
      : limits.maxDocumentBytes;
  const send: UploadCandidate[] = [];
  const skipped: ClientSkip[] = [];
  for (const candidate of candidates) {
    const folders = candidate.path.split('/').slice(0, -1);
    if (folders.some((folder) => SKIPPED_FOLDERS.has(folder))) {
      skipped.push({ path: candidate.path, reason: 'excluded-folder' });
    } else if (candidate.file.size > maxBytes) {
      skipped.push({ path: candidate.path, reason: 'too-large' });
    } else {
      send.push(candidate);
    }
  }
  return { send, skipped };
}

/** Splits into batches of at most `size` files, keeping the order. */
export function inBatches<T>(items: readonly T[], size: number): T[][] {
  const batches: T[][] = [];
  for (let start = 0; start < items.length; start += size) {
    batches.push(items.slice(start, start + size));
  }
  return batches;
}
