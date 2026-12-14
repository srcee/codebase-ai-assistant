import type { LatestIndexJobResponse } from '@codebase-ai/contracts';
import { formatRelativeTime } from './format-relative-time';
import { jobCounts } from './job-counts';

/** One line about the latest run of a source, for its collapsed card. */
export function summarizeLatestJob(
  latest: LatestIndexJobResponse | null,
  now: Date = new Date(),
): string {
  if (!latest) return 'Not indexed yet';
  const { job, issues } = latest;
  const removed = issues.filter((issue) => issue.status === 'removed').length;
  const counts = jobCounts(job, removed);
  if (job.status === 'queued') return 'Waiting to index';
  if (job.status === 'running') {
    return `Indexing: ${counts.processed} files checked`;
  }
  const when = formatRelativeTime(job.finishedAt ?? job.createdAt, now);
  if (job.status === 'failed') return `Last run failed ${when}`;
  return `${counts.changed} changed, ${counts.unchanged} unchanged, ${counts.removed} removed, ${when}`;
}
