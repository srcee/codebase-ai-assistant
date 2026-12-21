import {
  type JobStatus,
  type WaitReason,
  TERMINAL_JOB_STATUSES,
} from '../../../database/schema/shared/values';

const ACTIVE: readonly JobStatus[] = [
  'intake',
  'spec',
  'build',
  'gate',
  'review',
  'approve',
];

/** Moves a job may make; anything not listed is refused. Moving to the same status only changes the wait reason. */
export const ALLOWED_TRANSITIONS: Record<JobStatus, readonly JobStatus[]> = {
  queued: ['intake', 'spec', 'build', 'paused', 'rejected', 'failed', 'closed'],
  intake: [
    'needs_info',
    'spec',
    'needs_human',
    'paused',
    'rejected',
    'failed',
    'closed',
  ],
  needs_info: ['intake', 'rejected', 'closed'],
  spec: ['build', 'needs_human', 'paused', 'rejected', 'failed', 'closed'],
  build: ['gate', 'needs_human', 'paused', 'rejected', 'failed', 'closed'],
  gate: [
    'build',
    'review',
    'needs_human',
    'paused',
    'rejected',
    'failed',
    'closed',
  ],
  review: [
    'build',
    'approve',
    'awaiting_merge',
    'needs_human',
    'paused',
    'rejected',
    'failed',
    'closed',
  ],
  approve: [
    'build',
    'awaiting_merge',
    'merged',
    'needs_human',
    'paused',
    'rejected',
    'failed',
    'closed',
  ],
  awaiting_merge: ['merged', 'needs_human', 'rejected', 'closed'],
  needs_human: ['intake', 'spec', 'build', 'rejected', 'closed'],
  paused: [
    'queued',
    'intake',
    'spec',
    'build',
    'review',
    'approve',
    'rejected',
    'closed',
  ],
  merged: [],
  closed: [],
  rejected: [],
  failed: [],
};

/** Wait reasons a status accepts. `null` means the status may be working without one. */
export const ALLOWED_WAIT_REASONS: Record<
  JobStatus,
  readonly (WaitReason | null)[]
> = {
  queued: [
    'waiting_for_slot',
    'awaiting_run',
    'waiting_for_gate_slot',
    'project_not_public',
  ],
  intake: [null, 'provider_rate_limited', 'provider_unavailable'],
  needs_info: ['awaiting_author'],
  spec: [null, 'provider_rate_limited', 'provider_unavailable'],
  build: [null, 'provider_rate_limited', 'provider_unavailable'],
  gate: [null, 'waiting_for_gate_slot'],
  review: [null, 'provider_rate_limited', 'provider_unavailable'],
  approve: [null, 'provider_rate_limited', 'provider_unavailable'],
  awaiting_merge: ['awaiting_merge'],
  needs_human: [
    'round_limit',
    'budget_reached',
    'provider_unavailable',
    'runtime_limit',
    'runner_unavailable',
  ],
  paused: ['paused_by_human', 'project_not_public'],
  merged: [null],
  closed: [null],
  rejected: [null],
  failed: [null],
};

export function isTerminalStatus(status: JobStatus): boolean {
  return (TERMINAL_JOB_STATUSES as readonly JobStatus[]).includes(status);
}

/** Statuses where a job holds a project and machine slot. */
export const SLOT_HOLDING_STATUSES: readonly JobStatus[] = ACTIVE;

export function isSlotHolding(status: JobStatus): boolean {
  return SLOT_HOLDING_STATUSES.includes(status);
}

export function canTransition(
  from: JobStatus,
  to: JobStatus,
  waitChanged: boolean,
): boolean {
  if (from === to) return waitChanged && !isTerminalStatus(from);
  return ALLOWED_TRANSITIONS[from].includes(to);
}

export function acceptsWaitReason(
  status: JobStatus,
  waitReason: WaitReason | null,
): boolean {
  return ALLOWED_WAIT_REASONS[status].includes(waitReason);
}
