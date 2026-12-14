import { indexJobResponseFactory } from '@codebase-ai/shared-testing';
import { jobCounts, jobDurationMs } from './job-counts';

describe('jobCounts', () => {
  it('derives the unchanged files from what was processed', () => {
    const job = indexJobResponseFactory.build({
      filesDiscovered: 150,
      filesIndexed: 2,
      filesSkipped: 3,
      filesFailed: 1,
      chunksWritten: 9,
    });

    expect(jobCounts(job, 4)).toEqual({
      changed: 2,
      unchanged: 144,
      removed: 4,
      skipped: 3,
      failed: 1,
      chunks: 9,
      processed: 150,
    });
  });

  it('never reports a negative unchanged count', () => {
    const job = indexJobResponseFactory.build({
      filesDiscovered: 1,
      filesIndexed: 2,
      filesSkipped: 0,
      filesFailed: 0,
    });
    expect(jobCounts(job, 0).unchanged).toBe(0);
  });
});

describe('jobDurationMs', () => {
  it('is the time between start and finish', () => {
    const job = indexJobResponseFactory.build({
      startedAt: '2026-12-14T12:00:00.000Z',
      finishedAt: '2026-12-14T12:01:36.000Z',
    });
    expect(jobDurationMs(job)).toBe(96_000);
  });

  it('is null until the job has finished', () => {
    const job = indexJobResponseFactory.build({ finishedAt: null });
    expect(jobDurationMs(job)).toBeNull();
  });
});
