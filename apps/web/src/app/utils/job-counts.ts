import type { IndexJobResponse } from '@codebase-ai/contracts';

export interface JobCounts {
  /** Files parsed and embedded again in this run. */
  changed: number;
  /** Files seen but not touched because their content and chunking were the same. */
  unchanged: number;
  removed: number;
  skipped: number;
  failed: number;
  chunks: number;
  /** Files looked at so far; the total is not known while a job runs. */
  processed: number;
}

/**
 * The job counts every processed file in `filesDiscovered`, so what is left after
 * indexed, skipped and failed files is the unchanged ones.
 */
export function jobCounts(job: IndexJobResponse, removed: number): JobCounts {
  const unchanged =
    job.filesDiscovered - job.filesIndexed - job.filesSkipped - job.filesFailed;
  return {
    changed: job.filesIndexed,
    unchanged: Math.max(0, unchanged),
    removed,
    skipped: job.filesSkipped,
    failed: job.filesFailed,
    chunks: job.chunksWritten,
    processed: job.filesDiscovered,
  };
}

/** How long a finished run took; null while it has not both started and finished. */
export function jobDurationMs(job: IndexJobResponse): number | null {
  if (!job.startedAt || !job.finishedAt) return null;
  return new Date(job.finishedAt).getTime() - new Date(job.startedAt).getTime();
}
