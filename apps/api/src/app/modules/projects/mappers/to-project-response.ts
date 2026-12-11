import type { PrivacyMode, ProjectResponse } from '@codebase-ai/contracts';
import type { schema } from '@codebase-ai/server-database';

type ProjectRow = typeof schema.projects.$inferSelect;
type SourceRow = typeof schema.sources.$inferSelect;

export type ProjectSource = Pick<SourceRow, 'id' | 'privacyMode'>;

/** A project is shareable only when it has sources and every one is shareable, so an empty project stays local. */
export function toProjectResponse(
  row: ProjectRow,
  projectSources: readonly ProjectSource[],
): ProjectResponse {
  const shareableSourceCount = projectSources.filter(
    (source) => source.privacyMode === 'shareable',
  ).length;
  const localSourceCount = projectSources.length - shareableSourceCount;
  const effectiveMode: PrivacyMode =
    projectSources.length > 0 && localSourceCount === 0 ? 'shareable' : 'local';
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    sourceIds: projectSources.map((source) => source.id),
    effectiveMode,
    shareableSourceCount,
    localSourceCount,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
