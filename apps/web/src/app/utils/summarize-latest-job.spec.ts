import type { LatestIndexJobResponse } from '@codebase-ai/contracts';
import {
  indexedFileIssueFactory,
  indexJobResponseFactory,
} from '@codebase-ai/shared-testing';
import { summarizeLatestJob } from './summarize-latest-job';

const NOW = new Date('2026-12-14T12:00:00.000Z');
const latest = (
  overrides: Parameters<typeof indexJobResponseFactory.build>[0],
  issues: LatestIndexJobResponse['issues'] = [],
): LatestIndexJobResponse => ({
  job: indexJobResponseFactory.build({
    finishedAt: '2026-12-14T11:55:00.000Z',
    ...overrides,
  }),
  issues,
});

describe('summarizeLatestJob', () => {
  it('says so when a source was never indexed', () => {
    expect(summarizeLatestJob(null, NOW)).toBe('Not indexed yet');
  });

  it('counts what the run changed and left alone', () => {
    const summary = summarizeLatestJob(
      latest(
        {
          status: 'succeeded',
          filesDiscovered: 10,
          filesIndexed: 2,
          filesSkipped: 1,
          filesFailed: 0,
        },
        [
          indexedFileIssueFactory.build({
            status: 'removed',
            reason: 'removed',
          }),
        ],
      ),
      NOW,
    );
    expect(summary).toBe('2 changed, 7 unchanged, 1 removed, 5 minutes ago');
  });

  it('shows the progress of a running job', () => {
    expect(
      summarizeLatestJob(
        latest({ status: 'running', filesDiscovered: 12, finishedAt: null }),
        NOW,
      ),
    ).toBe('Indexing: 12 files checked');
  });

  it('names a failed run', () => {
    expect(summarizeLatestJob(latest({ status: 'failed' }), NOW)).toBe(
      'Last run failed 5 minutes ago',
    );
  });
});
