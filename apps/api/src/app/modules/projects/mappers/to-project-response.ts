import type { PrivacyMode, ProjectResponse } from '@codebase-ai/contracts';
import type { schema } from '@codebase-ai/server-database';

type ProjectRow = typeof schema.projects.$inferSelect;

export function toProjectResponse(row: ProjectRow): ProjectResponse {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    privacyMode: row.privacyMode as PrivacyMode,
    privacyModeChangedAt: row.privacyModeChangedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
