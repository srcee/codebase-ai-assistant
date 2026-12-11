import type {
  PrivacyMode,
  SourcePrivacyResponse,
} from '@codebase-ai/contracts';
import type { schema } from '@codebase-ai/server-database';

type SourceRow = typeof schema.sources.$inferSelect;

export function toSourcePrivacyResponse(row: SourceRow): SourcePrivacyResponse {
  return {
    id: row.id,
    privacyMode: row.privacyMode as PrivacyMode,
    privacyModeChangedAt: row.privacyModeChangedAt?.toISOString() ?? null,
  };
}
