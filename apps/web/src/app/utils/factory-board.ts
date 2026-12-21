import type {
  FactoryIssue,
  FactoryJob,
  FactoryJobStatus,
} from '../api/factory';

export type ColumnId =
  | 'backlog'
  | 'queued'
  | 'intake'
  | 'spec'
  | 'build'
  | 'gate_review'
  | 'approve'
  | 'awaiting_merge'
  | 'done'
  | 'needs_info'
  | 'needs_human'
  | 'paused'
  | 'failed'
  | 'rejected';

export interface BoardColumn {
  id: ColumnId;
  title: string;
  statuses: readonly FactoryJobStatus[];
  /** Only these columns accept a drop; the rest are driven by the lifecycle. */
  dropAction?: 'queue' | 'reject';
}

export const MAIN_COLUMNS: readonly BoardColumn[] = [
  { id: 'backlog', title: 'Backlog', statuses: [] },
  { id: 'queued', title: 'Queued', statuses: ['queued'], dropAction: 'queue' },
  { id: 'intake', title: 'Intake', statuses: ['intake'] },
  { id: 'spec', title: 'Spec', statuses: ['spec'] },
  { id: 'build', title: 'Build', statuses: ['build'] },
  { id: 'gate_review', title: 'Gate and review', statuses: ['gate', 'review'] },
  { id: 'approve', title: 'Approve', statuses: ['approve'] },
  {
    id: 'awaiting_merge',
    title: 'Awaiting merge',
    statuses: ['awaiting_merge'],
  },
  { id: 'done', title: 'Done', statuses: ['merged', 'closed'] },
];

export const SIDE_COLUMNS: readonly BoardColumn[] = [
  { id: 'needs_info', title: 'Needs info', statuses: ['needs_info'] },
  { id: 'needs_human', title: 'Needs human', statuses: ['needs_human'] },
  { id: 'paused', title: 'Paused', statuses: ['paused'] },
  { id: 'failed', title: 'Failed', statuses: ['failed'] },
  {
    id: 'rejected',
    title: 'Rejected',
    statuses: ['rejected'],
    dropAction: 'reject',
  },
];

const FINISHED: readonly FactoryJobStatus[] = [
  'merged',
  'closed',
  'rejected',
  'failed',
];

export const isActiveJob = (job: Pick<FactoryJob, 'status'>): boolean =>
  !FINISHED.includes(job.status);

export type DragItem =
  | { kind: 'issue'; issueNumber: number }
  | { kind: 'job'; job: FactoryJob };

export function canDrop(column: BoardColumn, item: DragItem): boolean {
  if (column.dropAction === 'queue') return item.kind === 'issue';
  if (column.dropAction === 'reject') {
    return item.kind === 'job' && isActiveJob(item.job);
  }
  return false;
}

/** Labeled open issues that no active job is working on. */
export function backlogIssues(
  issues: readonly FactoryIssue[],
  jobs: readonly FactoryJob[],
): FactoryIssue[] {
  const busy = new Set(jobs.filter(isActiveJob).map((job) => job.issueNumber));
  return issues.filter((issue) => !busy.has(issue.number));
}

export const jobsInColumn = (
  column: BoardColumn,
  jobs: readonly FactoryJob[],
): FactoryJob[] => jobs.filter((job) => column.statuses.includes(job.status));

const STEP_LABELS: Record<FactoryJobStatus, string> = {
  queued: 'Queued',
  intake: 'Intake',
  needs_info: 'Needs info',
  spec: 'Spec',
  build: 'Build',
  gate: 'Gate',
  review: 'Review',
  approve: 'Approve',
  awaiting_merge: 'Awaiting merge',
  needs_human: 'Needs human',
  merged: 'Merged',
  closed: 'Closed',
  rejected: 'Rejected',
  failed: 'Failed',
  paused: 'Paused',
};

export const stepLabel = (status: FactoryJobStatus): string =>
  STEP_LABELS[status];

const WAIT_LABELS: Record<string, string> = {
  waiting_for_slot: 'Waiting for a job slot',
  awaiting_run: 'Waiting for Run',
  waiting_for_gate_slot: 'Waiting for a gate slot',
  provider_rate_limited: 'Provider rate limited',
  provider_unavailable: 'Provider unavailable',
  budget_reached: 'Budget reached',
  awaiting_author: 'Waiting for the author',
  awaiting_merge: 'Waiting for the merge',
  round_limit: 'Round limit reached',
  project_not_public: 'Project is not public',
  paused_by_human: 'Paused by a human',
  runtime_limit: 'Coding agent hit its limit',
  runner_unavailable: 'Runner unavailable',
};

export const waitReasonLabel = (reason: string): string =>
  WAIT_LABELS[reason] ?? reason;
