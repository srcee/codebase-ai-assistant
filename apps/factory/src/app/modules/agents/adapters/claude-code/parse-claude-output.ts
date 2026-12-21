import { z } from 'zod';
import type { ModelUsage } from '../../../models/types/model-client';
import type { RuntimeExitReason } from '../../types/agent-runtime';

const MAX_SUMMARY_CHARS = 20_000;

const resultSchema = z
  .object({
    type: z.literal('result'),
    subtype: z.string().optional(),
    is_error: z.boolean().optional(),
    result: z.string().optional(),
    terminal_reason: z.string().optional(),
    api_error_status: z.number().nullable().optional(),
    usage: z
      .object({
        input_tokens: z.number().nonnegative(),
        output_tokens: z.number().nonnegative(),
        cache_read_input_tokens: z.number().nonnegative().optional(),
        cache_creation_input_tokens: z.number().nonnegative().optional(),
      })
      .optional(),
  })
  .loose();

export interface ParsedClaudeRun {
  summary: string;
  usage: ModelUsage | null;
  exitReason: RuntimeExitReason;
  rateLimited: boolean;
}

/** The last JSON object in the output is the run's result; anything else printed before it is ignored. */
function lastJsonObject(output: string): unknown {
  const trimmed = output.trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    const lines = trimmed.split('\n').filter((line) => line.startsWith('{'));
    for (let index = lines.length - 1; index >= 0; index -= 1) {
      try {
        return JSON.parse(lines[index]);
      } catch {
        continue;
      }
    }
  }
  return null;
}

/** Reads the JSON Claude Code prints in `--output-format json`; unparseable output counts as an error without usage. */
export function parseClaudeOutput(
  output: string,
  exitCode: number | null,
): ParsedClaudeRun {
  const parsed = resultSchema.safeParse(lastJsonObject(output));
  if (!parsed.success) {
    return {
      summary: '',
      usage: null,
      exitReason: 'error',
      rateLimited: false,
    };
  }
  const result = parsed.data;
  const maxTurns =
    result.subtype === 'error_max_turns' ||
    result.terminal_reason === 'max_turns';
  const failed =
    result.is_error === true || (exitCode !== null && exitCode !== 0);
  const usage = result.usage
    ? {
        input: result.usage.input_tokens,
        output: result.usage.output_tokens,
        cacheRead: result.usage.cache_read_input_tokens ?? 0,
        cacheWrite: result.usage.cache_creation_input_tokens ?? 0,
      }
    : null;
  return {
    summary: (result.result ?? '').slice(0, MAX_SUMMARY_CHARS),
    usage,
    exitReason: maxTurns ? 'max_turns' : failed ? 'error' : 'completed',
    rateLimited: result.api_error_status === 429,
  };
}
