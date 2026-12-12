import type { SourceRef } from '../types/source-ref';

export const sourcePath = (source: SourceRef): string =>
  source.kind === 'codebase'
    ? `/codebases/${source.id}`
    : `/document-collections/${source.id}`;

/** One route re-reads any source: only changed files are parsed and embedded. */
export const startJobPath = (source: SourceRef): string =>
  `/sources/${source.id}/index`;
