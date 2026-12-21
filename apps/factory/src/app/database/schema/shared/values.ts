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
  'runtime_limit',
  'runner_unavailable',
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

export const ARTIFACT_KINDS = [
  'checks',
  'intake',
  'spec',
  'build_notes',
  'review_code',
  'review_security',
  'review_ux',
  'review_ui',
] as const;
export type ArtifactKind = (typeof ARTIFACT_KINDS)[number];

export const REVIEW_KINDS = ['code', 'security', 'ux', 'ui'] as const;
export type ReviewKind = (typeof REVIEW_KINDS)[number];

export const REVIEW_VERDICTS = ['PASS', 'CHANGES'] as const;
export type ReviewVerdict = (typeof REVIEW_VERDICTS)[number];

export const ROUND_TRIGGERS = [
  'initial',
  'gate_failed',
  'changes',
  'conflict',
  'human',
] as const;
export type RoundTrigger = (typeof ROUND_TRIGGERS)[number];

export const BUILDER_EXITS = [
  'completed',
  'max_turns',
  'timeout',
  'error',
  'policy_violation',
] as const;
export type BuilderExit = (typeof BUILDER_EXITS)[number];

export const AGENT_RUNTIMES = ['claude-code', 'codex'] as const;
export type AgentRuntimeId = (typeof AGENT_RUNTIMES)[number];

export const INTAKE_VERDICTS = ['ACCEPT', 'NEEDS_INFO', 'REJECT'] as const;
export type IntakeVerdict = (typeof INTAKE_VERDICTS)[number];

export const USAGE_OUTCOMES = ['ok', 'error', 'rate_limited'] as const;
export type UsageOutcome = (typeof USAGE_OUTCOMES)[number];

export const quoteList = (values: readonly string[]): string =>
  values.map((value) => `'${value}'`).join(', ');
