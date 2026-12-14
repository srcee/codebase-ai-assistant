import type { GrepResponse } from '@codebase-ai/contracts';
import type { EvidenceProject } from '../types/external-search-scope';
import type { GrepOutcome } from '../types/grep-outcome';

/** Adds the project of each source; a hit from a source outside the scope map is dropped. */
export function toGrepResponse(
  outcome: GrepOutcome,
  projectOfSource: ReadonlyMap<string, EvidenceProject>,
): GrepResponse {
  const inProject = <T extends { sourceId: string }>(item: T) => {
    const project = projectOfSource.get(item.sourceId);
    return project
      ? [{ ...item, projectId: project.id, projectName: project.name }]
      : [];
  };
  return {
    matches: outcome.matches.flatMap(inProject),
    totalHits: outcome.totalHits,
    fileCount: outcome.fileCount,
    truncated: outcome.totalHits > outcome.matches.length,
    files: outcome.files.flatMap(inProject),
    searchedFiles: outcome.searchedFiles,
    skippedPaths: outcome.skippedPaths,
    failedFiles: outcome.failedFiles,
  };
}
