export const JOB_STATUSES = [
  'queued',
  'intake',
  'needs_info',
  'spec',
  'build',
  'gate',
  'review',
  'approve',
  'awaiting_merge',
  'needs_human',
  'merged',
  'closed',
  'rejected',
  'failed',
  'paused',
] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const TERMINAL_JOB_STATUSES = [
  'merged',
  'closed',
  'rejected',
  'failed',
] as const satisfies readonly JobStatus[];

export const WAIT_REASONS = [
  'waiting_for_slot',
  'awaiting_run',
  'waiting_for_gate_slot',
  'provider_rate_limited',
  'provider_unavailable',
  'budget_reached',
  'awaiting_author',
  'awaiting_merge',
  'round_limit',
  'project_not_public',
  'paused_by_human',
] as const;
export type WaitReason = (typeof WAIT_REASONS)[number];

export const JOB_RISKS = ['low', 'medium', 'high'] as const;
export type JobRisk = (typeof JOB_RISKS)[number];

export const AGENT_ROLES = [
  'intake',
  'spec_writer',
  'builder',
  'reviewer_code',
  'reviewer_security',
  'reviewer_ux',
  'reviewer_ui',
  'approver',
] as const;
export type AgentRole = (typeof AGENT_ROLES)[number];
export const JOB_ACTORS = ['human', 'system', ...AGENT_ROLES] as const;
export type JobActor = (typeof JOB_ACTORS)[number];

export const GATE_RESULTS = ['pass', 'fail', 'error'] as const;
export type GateResult = (typeof GATE_RESULTS)[number];

export const ARTIFACT_KINDS = ['checks', 'intake', 'spec'] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

export const INTAKE_VERDICTS = ['ACCEPT', 'NEEDS_INFO', 'REJECT'] as const;
export type IntakeVerdict = (typeof INTAKE_VERDICTS)[number];

export const USAGE_OUTCOMES = ['ok', 'error', 'rate_limited'] as const;
export type UsageOutcome = (typeof USAGE_OUTCOMES)[number];

export const quoteList = (values: readonly string[]): string =>
  values.map((value) => `'${value}'`).join(', ');
