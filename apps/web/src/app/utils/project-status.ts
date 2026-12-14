import type { SourceStatus } from '@codebase-ai/contracts';

export interface ProjectStatus {
  label: string;
  /** Undefined uses the theme accent. */
  color: string | undefined;
}

/** The state of a whole project, worked out from its sources: the worst one wins. */
export function projectStatus(
  statuses: readonly SourceStatus[],
): ProjectStatus {
  if (statuses.length === 0) return { label: 'No sources', color: 'gray' };
  const failed = statuses.filter((status) => status === 'failed').length;
  if (failed > 0) return { label: `${failed} failed`, color: 'red' };
  if (statuses.includes('indexing')) {
    return { label: 'Indexing', color: undefined };
  }
  if (statuses.includes('registered')) {
    return { label: 'Not indexed', color: 'gray' };
  }
  return { label: 'Ready', color: 'green' };
}
