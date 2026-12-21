import type {
  ArtifactRow,
  JobEventRow,
  JobRow,
  RoundRow,
} from '../types/job-rows';
import type {
  JobArtifactResponse,
  JobEventResponse,
  JobResponse,
  JobRoundResponse,
} from '../types/job-responses';

const iso = (value: Date | null): string | null =>
  value ? value.toISOString() : null;

/** The worktree path stays on the server; the UI only needs the branch. */
export function toJobResponse(
  job: JobRow,
  roundCount: number,
  costUsd: number,
): JobResponse {
  return {
    id: job.id,
    projectId: job.projectId,
    issueNumber: job.issueNumber,
    issueTitle: job.issueTitle,
    status: job.status,
    waitReason: job.waitReason,
    risk: job.risk,
    surfaces: job.surfaces,
    branch: job.branch,
    prNumber: job.prNumber,
    roundCount,
    diskUsageBytes: job.diskUsageBytes,
    costUsd,
    runRequested: job.runRequestedAt !== null,
    createdAt: job.createdAt.toISOString(),
    updatedAt: job.updatedAt.toISOString(),
    startedAt: iso(job.startedAt),
    finishedAt: iso(job.finishedAt),
  };
}

export const toEventResponse = (event: JobEventRow): JobEventResponse => ({
  id: event.id,
  fromStatus: event.fromStatus,
  toStatus: event.toStatus,
  waitReason: event.waitReason,
  actor: event.actor,
  reasonCode: event.reasonCode,
  note: event.note,
  createdAt: event.createdAt.toISOString(),
});

export const toRoundResponse = (round: RoundRow): JobRoundResponse => ({
  id: round.id,
  roundNumber: round.roundNumber,
  trigger: round.trigger,
  gateResult: round.gateResult,
  builderExit: round.builderExit,
  headSha: round.headSha,
  diffStats: round.diffStats,
  startedAt: round.startedAt.toISOString(),
  finishedAt: iso(round.finishedAt),
});

export const toArtifactResponse = (
  artifact: ArtifactRow,
): JobArtifactResponse => ({
  id: artifact.id,
  roundId: artifact.roundId,
  kind: artifact.kind,
  verdict: artifact.verdict,
  body: artifact.body,
  evidencePaths: artifact.evidencePaths,
  filesLikelyTouched: artifact.filesLikelyTouched,
  createdAt: artifact.createdAt.toISOString(),
});
