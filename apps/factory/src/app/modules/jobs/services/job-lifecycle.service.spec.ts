import { eq } from 'drizzle-orm';
import { faker } from '@codebase-ai/shared-testing';
import { factoryJobEvents } from '../../../database/schema/factory-job-events/table';
import { factoryJobs } from '../../../database/schema/factory-jobs/table';
import {
  JOB_STATUSES,
  type JobStatus,
  type WaitReason,
} from '../../../database/schema/shared/values';
import { jobInsertFactory } from '../../../../testing/factories/job.factory';
import { describeWithFactoryDatabase } from '../../../../testing/factory-test-database';
import { ActiveJobExistsError } from '../errors/active-job-exists.error';
import { IllegalJobTransitionError } from '../errors/illegal-job-transition.error';
import { InvalidWaitReasonError } from '../errors/invalid-wait-reason.error';
import { JobNotFoundError } from '../errors/job-not-found.error';
import { JobStateConflictError } from '../errors/job-state-conflict.error';
import {
  ALLOWED_TRANSITIONS,
  ALLOWED_WAIT_REASONS,
  isTerminalStatus,
} from '../utils/job-transitions';
import { JobLifecycleService } from './job-lifecycle.service';

const firstReason = (status: JobStatus): WaitReason | null =>
  ALLOWED_WAIT_REASONS[status][0];

describeWithFactoryDatabase('JobLifecycleService', 'lifecycle', (database) => {
  const lifecycle = () => new JobLifecycleService(database().service);

  const seed = async (status: JobStatus) => {
    const [job] = await database()
      .db.insert(factoryJobs)
      .values(
        jobInsertFactory.build({ status, waitReason: firstReason(status) }),
      )
      .returning();
    return job;
  };

  const events = (jobId: string) =>
    database()
      .db.select()
      .from(factoryJobEvents)
      .where(eq(factoryJobEvents.jobId, jobId));

  it('opens a queued job with a wait reason and one created event', async () => {
    const input = jobInsertFactory.build();
    const job = await lifecycle().open({
      projectId: input.projectId,
      issueNumber: input.issueNumber,
      issueTitle: input.issueTitle,
      actor: 'human',
    });

    expect(job).toMatchObject({
      status: 'queued',
      waitReason: 'waiting_for_slot',
    });
    expect(await events(job.id)).toMatchObject([
      {
        fromStatus: null,
        toStatus: 'queued',
        waitReason: 'waiting_for_slot',
        actor: 'human',
        reasonCode: 'created',
      },
    ]);
  });

  it('allows one active job per issue until it ends', async () => {
    const input = jobInsertFactory.build();
    const open = () =>
      lifecycle().open({
        projectId: input.projectId,
        issueNumber: input.issueNumber,
        issueTitle: input.issueTitle,
        actor: 'human',
      });
    const first = await open();

    await expect(open()).rejects.toBeInstanceOf(ActiveJobExistsError);

    await lifecycle().transition(first.id, {
      to: 'rejected',
      actor: 'human',
      reasonCode: 'rejected_by_human',
    });
    await expect(open()).resolves.toMatchObject({ status: 'queued' });
  });

  const allowed = JOB_STATUSES.flatMap((from) =>
    ALLOWED_TRANSITIONS[from].map((to) => [from, to] as const),
  );
  it.each(allowed)(
    'moves %s to %s and writes exactly one event',
    async (from, to) => {
      const job = await seed(from);
      const waitReason = firstReason(to);

      const updated = await lifecycle().transition(job.id, {
        to,
        waitReason,
        actor: 'system',
        reasonCode: 'test',
        note: 'moved',
      });

      expect(updated).toMatchObject({ status: to, waitReason });
      expect(await events(job.id)).toMatchObject([
        { fromStatus: from, toStatus: to, waitReason, note: 'moved' },
      ]);
    },
  );

  const refused = JOB_STATUSES.flatMap((from) =>
    JOB_STATUSES.filter(
      (to) => to !== from && !ALLOWED_TRANSITIONS[from].includes(to),
    ).map((to) => [from, to] as const),
  );
  it.each(refused)('refuses %s to %s and writes nothing', async (from, to) => {
    const job = await seed(from);

    await expect(
      lifecycle().transition(job.id, {
        to,
        waitReason: firstReason(to),
        actor: 'system',
        reasonCode: 'test',
      }),
    ).rejects.toBeInstanceOf(IllegalJobTransitionError);

    expect(await events(job.id)).toEqual([]);
    const [stored] = await database()
      .db.select()
      .from(factoryJobs)
      .where(eq(factoryJobs.id, job.id));
    expect(stored.status).toBe(from);
  });

  it.each([
    'queued',
    'paused',
    'needs_human',
    'needs_info',
    'awaiting_merge',
  ] as const)(
    'refuses to leave a job in %s without a wait reason',
    async (to) => {
      const job = await seed('build');

      const move = lifecycle().transition(job.id, {
        to: to,
        actor: 'system',
        reasonCode: 'test',
      });

      await expect(move).rejects.toThrow();
      expect(await events(job.id)).toEqual([]);
    },
  );

  it('refuses a wait reason on a finished job and one the status does not accept', async () => {
    const job = await seed('build');

    await expect(
      lifecycle().transition(job.id, {
        to: 'failed',
        waitReason: 'waiting_for_slot',
        actor: 'system',
        reasonCode: 'test',
      }),
    ).rejects.toBeInstanceOf(InvalidWaitReasonError);
    await expect(
      lifecycle().transition(job.id, {
        to: 'paused',
        waitReason: 'awaiting_author',
        actor: 'system',
        reasonCode: 'test',
      }),
    ).rejects.toBeInstanceOf(InvalidWaitReasonError);
  });

  it('records a change of wait reason as an event and refuses a no-op', async () => {
    const job = await seed('queued');

    await lifecycle().transition(job.id, {
      to: 'queued',
      waitReason: 'project_not_public',
      actor: 'system',
      reasonCode: 'project_not_public',
    });
    await expect(
      lifecycle().transition(job.id, {
        to: 'queued',
        waitReason: 'project_not_public',
        actor: 'system',
        reasonCode: 'project_not_public',
      }),
    ).rejects.toBeInstanceOf(IllegalJobTransitionError);

    expect(await events(job.id)).toHaveLength(1);
  });

  it('records a same-status move that adds a new reason or note, and refuses a repeat', async () => {
    const job = await seed('queued');
    const hold = (note: string) =>
      lifecycle().transition(job.id, {
        to: 'queued',
        waitReason: 'waiting_for_slot',
        actor: 'system',
        reasonCode: 'held_by_limit',
        note,
      });

    await hold('project concurrency limit');
    await expect(hold('project concurrency limit')).rejects.toBeInstanceOf(
      IllegalJobTransitionError,
    );
    await hold('machine job limit');

    expect((await events(job.id)).map((event) => event.note)).toEqual([
      'project concurrency limit',
      'machine job limit',
    ]);
  });

  it('refuses a move when the job is no longer in the expected state', async () => {
    const job = await seed('build');

    await expect(
      lifecycle().transition(job.id, {
        to: 'gate',
        expectedStatus: 'queued',
        actor: 'human',
        reasonCode: 'test',
      }),
    ).rejects.toBeInstanceOf(JobStateConflictError);
    await expect(
      lifecycle().transition(faker.string.uuid(), {
        to: 'gate',
        actor: 'human',
        reasonCode: 'test',
      }),
    ).rejects.toBeInstanceOf(JobNotFoundError);
  });

  it('applies a patch and the finish time in the same transaction as the move', async () => {
    const job = await seed('queued');
    const worktreePath = faker.system.directoryPath();

    const started = await lifecycle().transition(job.id, {
      to: 'build',
      actor: 'system',
      reasonCode: 'started',
      patch: { branch: 'factory/1-x', worktreePath },
    });
    const ended = await lifecycle().transition(job.id, {
      to: 'failed',
      actor: 'system',
      reasonCode: 'failed',
    });

    expect(started).toMatchObject({ branch: 'factory/1-x', worktreePath });
    expect(started.finishedAt).toBeNull();
    expect(ended.finishedAt).toBeInstanceOf(Date);
  });

  it('never leaves a job in a waiting status without a wait reason, even for direct writes', async () => {
    const job = await seed('build');

    await expect(
      database().pool.query(
        "update factory_jobs set status = 'queued', wait_reason = null where id = $1",
        [job.id],
      ),
    ).rejects.toThrow(/factory_jobs_wait_reason_required_check/);
  });

  it('keeps events append-only, even for direct writes', async () => {
    const job = await seed('build');
    await lifecycle().transition(job.id, {
      to: 'gate',
      waitReason: 'waiting_for_gate_slot',
      actor: 'human',
      reasonCode: 'gate_requested',
    });

    await expect(
      database().pool.query(
        "update factory_job_events set reason_code = 'rewritten' where job_id = $1",
        [job.id],
      ),
    ).rejects.toThrow(/append-only/);
    expect((await events(job.id))[0].reasonCode).toBe('gate_requested');
  });

  it('resumes from the stored state after a restart', async () => {
    const job = await seed('build');
    await lifecycle().transition(job.id, {
      to: 'paused',
      waitReason: 'paused_by_human',
      actor: 'human',
      reasonCode: 'paused_by_human',
    });

    const afterRestart = new JobLifecycleService(database().service);
    const last = await afterRestart.lastEvent(job.id);

    expect(last).toMatchObject({
      fromStatus: 'build',
      toStatus: 'paused',
      waitReason: 'paused_by_human',
    });
  });

  it('keeps a wait reason on every non-working status the table allows', () => {
    for (const status of JOB_STATUSES) {
      const reasons = ALLOWED_WAIT_REASONS[status];
      if (isTerminalStatus(status)) expect(reasons).toEqual([null]);
      else expect(reasons.length).toBeGreaterThan(0);
    }
  });
});
