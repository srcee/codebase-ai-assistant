import { z } from 'zod';
import type { ModelUsage } from '../../../models/types/model-client';
import type { RuntimeExitReason } from '../../types/agent-runtime';

const MAX_SUMMARY_CHARS = 20_000;

const eventSchema = z
  .object({
    type: z.string(),
    message: z.string().optional(),
    item: z
      .object({ type: z.string().optional(), text: z.string().optional() })
      .loose()
      .optional(),
    usage: z
      .object({
        input_tokens: z.number().nonnegative().optional(),
        cached_input_tokens: z.number().nonnegative().optional(),
        output_tokens: z.number().nonnegative().optional(),
      })
      .optional(),
  })
  .loose();

export interface ParsedCodexRun {
  summary: string;
  usage: ModelUsage | null;
  exitReason: RuntimeExitReason;
  rateLimited: boolean;
}

/** Reads the JSON lines `codex exec --json` prints: the last agent message is the summary and each finished turn adds its usage. */
export function parseCodexEvents(
  output: string,
  exitCode: number | null,
): ParsedCodexRun {
  let summary = '';
  let failed = exitCode !== null && exitCode !== 0;
  let rateLimited = false;
  let usage: ModelUsage | null = null;
  for (const line of output.split('\n')) {
    if (!line.startsWith('{')) continue;
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch {
      continue;
    }
    const parsed = eventSchema.safeParse(json);
    if (!parsed.success) continue;
    const event = parsed.data;
    if (
      event.type === 'item.completed' &&
      event.item?.type === 'agent_message'
    ) {
      summary = event.item.text ?? summary;
    } else if (event.type === 'turn.completed' && event.usage) {
      const total = event.usage.input_tokens ?? 0;
      const cached = Math.min(event.usage.cached_input_tokens ?? 0, total);
      usage ??= { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 };
      usage.input += total - cached;
      usage.cacheRead += cached;
      usage.output += event.usage.output_tokens ?? 0;
    } else if (event.type === 'turn.failed' || event.type === 'error') {
      // Retries print `error` events too, so only a failed turn or a bad exit code ends the run as an error.
      if (event.type === 'turn.failed') failed = true;
      if (/\b429\b|rate.?limit/i.test(event.message ?? '')) rateLimited = true;
    }
  }
  return {
    summary: summary.slice(0, MAX_SUMMARY_CHARS),
    usage,
    exitReason: failed ? 'error' : 'completed',
    rateLimited,
  };
}
