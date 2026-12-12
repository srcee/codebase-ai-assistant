import type {
  CodebaseResponse,
  CodebaseStatus,
  SourceOrigin,
} from '@codebase-ai/contracts';
import type { schema } from '@codebase-ai/server-database';

type CodebaseRow = typeof schema.sources.$inferSelect;

/** Deliberately omits the canonical absolute path. */
export function toCodebaseResponse(
  row: CodebaseRow,
  relativePath: string | null,
): CodebaseResponse {
  return {
    id: row.id,
    projectId: row.projectId,
    name: row.name,
    origin: row.origin as SourceOrigin,
    relativePath,
    status: row.status as CodebaseStatus,
    lastIndexedCommit: row.lastIndexedCommit,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
