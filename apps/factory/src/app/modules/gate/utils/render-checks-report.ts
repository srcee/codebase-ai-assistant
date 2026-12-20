import type { GateOutcome } from '../types/gate-outcome';

const RESULT_TITLE = {
  pass: 'Passed',
  fail: 'Failed',
  error: 'Error',
} as const;

const REASON_TEXT: Record<GateOutcome['reason'], string> = {
  passed: 'The checks command exited with code 0.',
  checks_failed: 'The checks command exited with a non-zero code.',
  timed_out: 'The checks command ran past its timeout and was stopped.',
  protected_paths:
    'The change touches protected paths, so the checks were not run.',
  not_configured: 'The checks command is not configured.',
  spawn_failed: 'The checks command could not be started.',
  aborted: 'The checks were stopped because the job was paused or rejected.',
  error: 'The gate could not run.',
};

/** A fence longer than any backtick run in the output, so the output cannot close it early. */
function fenceFor(text: string): string {
  const longest = Math.max(
    0,
    ...(text.match(/`+/g) ?? []).map((run) => run.length),
  );
  return '`'.repeat(Math.max(3, longest + 1));
}

export interface ChecksReportContext {
  command: string;
  baseBranch: string;
  slot: number | null;
  outputLimitBytes: number;
}

export function renderChecksReport(
  outcome: GateOutcome,
  context: ChecksReportContext,
): string {
  const lines = [
    `## Checks: ${RESULT_TITLE[outcome.result]}`,
    '',
    REASON_TEXT[outcome.reason],
    '',
    `- Command: \`${context.command.replace(/`/g, "'").replace(/\s+/g, ' ').slice(0, 300)}\``,
    `- Base branch: \`${context.baseBranch}\``,
    `- Exit code: ${outcome.exitCode ?? 'none'}`,
    `- Duration: ${(outcome.durationMs / 1000).toFixed(1)} s`,
  ];
  if (context.slot !== null) lines.push(`- Gate slot: ${context.slot}`);
  if (outcome.truncated) {
    lines.push(`- Output was truncated at ${context.outputLimitBytes} bytes`);
  }
  if (outcome.protectedPaths.length > 0) {
    lines.push('', '### Protected paths touched', '');
    for (const path of outcome.protectedPaths.slice(0, 100)) {
      lines.push(`- \`${path.replace(/`/g, "'")}\``);
    }
  }
  if (outcome.output.length > 0) {
    const fence = fenceFor(outcome.output);
    lines.push('', '### Output', '', `${fence}text`, outcome.output, fence);
  }
  return `${lines.join('\n')}\n`;
}
