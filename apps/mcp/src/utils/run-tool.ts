import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { ToolError } from '../errors/tool-error';
import { logLine } from './log-line';

export interface ToolOutcome {
  text: string;
  structured: Record<string, unknown>;
  /** Counts for the log line, for example `results=3`. */
  counts?: Record<string, number>;
}

const UNEXPECTED_MESSAGE = 'The tool failed unexpectedly.';

/** Turns a tool body into a result; the log line holds the tool name, status, duration, and counts only. */
export async function runTool(
  name: string,
  body: () => Promise<ToolOutcome>,
): Promise<CallToolResult> {
  const started = Date.now();
  const log = (status: string, counts: Record<string, number> = {}): void =>
    logLine(
      [
        `tool=${name}`,
        `status=${status}`,
        `duration=${Date.now() - started}ms`,
        ...Object.entries(counts).map(([key, value]) => `${key}=${value}`),
      ].join(' '),
    );
  try {
    const outcome = await body();
    log('ok', outcome.counts);
    return {
      content: [{ type: 'text', text: outcome.text }],
      structuredContent: outcome.structured,
    };
  } catch (error) {
    log('error');
    return {
      content: [
        {
          type: 'text',
          text: error instanceof ToolError ? error.message : UNEXPECTED_MESSAGE,
        },
      ],
      isError: true,
    };
  }
}
