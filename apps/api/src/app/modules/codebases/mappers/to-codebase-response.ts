import type {
  CodebaseResponse,
  CodebaseStatus,
  PrivacyMode,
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
    name: row.name,
    relativePath,
    status: row.status as CodebaseStatus,
    privacyMode: row.privacyMode as PrivacyMode,
    lastIndexedCommit: row.lastIndexedCommit,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
