import {
  factoryIssueFactory,
  factoryJobFactory,
} from '../../testing/factory-fixtures';
import {
  MAIN_COLUMNS,
  SIDE_COLUMNS,
  backlogIssues,
  canDrop,
  isActiveJob,
  jobsInColumn,
} from './factory-board';

const column = (id: string) =>
  [...MAIN_COLUMNS, ...SIDE_COLUMNS].find((candidate) => candidate.id === id) ??
  (() => {
    throw new Error(`No column ${id}`);
  })();

describe('factory board columns', () => {
  it('lists the pipeline left to right and keeps the side lane apart', () => {
    expect(MAIN_COLUMNS.map((item) => item.title)).toEqual([
      'Backlog',
      'Queued',
      'Intake',
      'Spec',
      'Build',
      'Gate and review',
      'Approve',
      'Awaiting merge',
      'Done',
    ]);
    expect(SIDE_COLUMNS.map((item) => item.title)).toEqual([
      'Needs info',
      'Needs human',
      'Paused',
      'Failed',
      'Rejected',
    ]);
  });

  it('puts every job status in exactly one column', () => {
    const statuses = [...MAIN_COLUMNS, ...SIDE_COLUMNS].flatMap(
      (item) => item.statuses,
    );

    expect(new Set(statuses).size).toBe(statuses.length);
    expect(statuses).toHaveLength(15);
  });

  it('groups gate and review together and merged with closed', () => {
    const gate = factoryJobFactory.build({ status: 'gate' });
    const review = factoryJobFactory.build({ status: 'review' });
    const merged = factoryJobFactory.build({ status: 'merged' });
    const closed = factoryJobFactory.build({ status: 'closed' });
    const jobs = [gate, review, merged, closed];

    expect(jobsInColumn(column('gate_review'), jobs)).toEqual([gate, review]);
    expect(jobsInColumn(column('done'), jobs)).toEqual([merged, closed]);
  });
});

describe('backlogIssues', () => {
  it('hides issues that have an active job and keeps those with only finished jobs', () => {
    const working = factoryIssueFactory.build();
    const rejectedBefore = factoryIssueFactory.build();
    const untouched = factoryIssueFactory.build();
    const jobs = [
      factoryJobFactory.build({
        issueNumber: working.number,
        status: 'queued',
      }),
      factoryJobFactory.build({
        issueNumber: rejectedBefore.number,
        status: 'rejected',
      }),
    ];

    expect(backlogIssues([working, rejectedBefore, untouched], jobs)).toEqual([
      rejectedBefore,
      untouched,
    ]);
  });
});

describe('canDrop', () => {
  const issue = {
    kind: 'issue',
    issueNumber: factoryIssueFactory.build().number,
  } as const;

  it('accepts an issue only on Queued', () => {
    expect(canDrop(column('queued'), issue)).toBe(true);
    for (const item of [...MAIN_COLUMNS, ...SIDE_COLUMNS]) {
      if (item.id !== 'queued') expect(canDrop(item, issue)).toBe(false);
    }
  });

  it('accepts an active job only on Rejected', () => {
    const job = {
      kind: 'job',
      job: factoryJobFactory.build({ status: 'build' }),
    } as const;

    expect(canDrop(column('rejected'), job)).toBe(true);
    for (const item of [...MAIN_COLUMNS, ...SIDE_COLUMNS]) {
      if (item.id !== 'rejected') expect(canDrop(item, job)).toBe(false);
    }
  });

  it('refuses to reject or re-queue a finished job', () => {
    const finished = {
      kind: 'job',
      job: factoryJobFactory.build({ status: 'merged' }),
    } as const;

    expect(isActiveJob(finished.job)).toBe(false);
    expect(canDrop(column('rejected'), finished)).toBe(false);
    expect(canDrop(column('queued'), finished)).toBe(false);
  });
});
