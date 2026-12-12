import type { RetrievedEvidence } from '@codebase-ai/contracts';
import { formatLocator } from '../../generation/utils/format-locator';
import type { EvidenceProject } from '../types/external-search-scope';
import type { RetrievedChunk } from '../types/retrieved-chunk';

/** Leaves out chunk ids, scores, and ranks. */
export function toRetrievedEvidence(
  chunk: RetrievedChunk,
  project: EvidenceProject,
): RetrievedEvidence {
  return {
    projectId: project.id,
    projectName: project.name,
    sourceId: chunk.sourceId,
    sourceName: chunk.sourceName,
    sourceKind: chunk.sourceKind,
    relativePath: chunk.relativePath,
    title: chunk.title,
    contentKind: chunk.contentKind,
    locator: chunk.locator,
    location: formatLocator(chunk.locator),
    content: chunk.content,
  };
}
