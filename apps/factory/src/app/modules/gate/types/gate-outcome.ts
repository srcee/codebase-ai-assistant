import type { GateResult } from '../../../database/schema/shared/values';

export type GateReason =
  | 'passed'
  | 'checks_failed'
  | 'timed_out'
  | 'protected_paths'
  | 'not_configured'
  | 'spawn_failed'
  | 'aborted'
  | 'error';

export interface GateOutcome {
  result: GateResult;
  reason: GateReason;
  exitCode: number | null;
  durationMs: number;
  timedOut: boolean;
  truncated: boolean;
  output: string;
  /** Changed files that match a protected glob. */
  protectedPaths: string[];
}

export function emptyOutcome(
  result: GateResult,
  reason: GateReason,
  overrides: Partial<GateOutcome> = {},
): GateOutcome {
  return {
    result,
    reason,
    exitCode: null,
    durationMs: 0,
    timedOut: false,
    truncated: false,
    output: '',
    protectedPaths: [],
    ...overrides,
  };
}
