import type { AppConfig } from '@codebase-ai/server-config';
import type { ContextBudget } from './apply-context-budget';

/** The environment ceiling of RETRIEVAL_MAX_CONTEXT_CHARS. */
const MAX_CONTEXT_CHARS = 200_000;

/** A larger `limit` grows the character budget in proportion, so extra chunks are not starved of room. */
export function contextBudgetFor(
  config: AppConfig['retrieval'],
  limit: number | undefined,
): ContextBudget {
  const maxChunks = limit ?? config.maxChunks;
  const scaled = Math.ceil(
    (config.maxContextChars * maxChunks) / config.maxChunks,
  );
  return {
    maxChunks,
    maxContextChars: Math.min(
      MAX_CONTEXT_CHARS,
      Math.max(config.maxContextChars, scaled),
    ),
  };
}
