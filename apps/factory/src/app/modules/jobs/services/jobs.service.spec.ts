import { eq } from 'drizzle-orm';
import { faker } from '@codebase-ai/shared-testing';
import { factoryJobs } from '../../../database/schema/factory-jobs/table';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import { factoryUsage } from '../../../database/schema/factory-usage/table';
import {
  jobInsertFactory,
  usageInsertFactory,
} from '../../../../testing/factories/job.factory';
import { describeWithFactoryDatabase } from '../../../../testing/factory-test-database';
import { FactoryProjectNotPublicError } from '../../projects/errors/factory-project-not-public.error';
import type {
  FactoryProjectLink,
  FactoryProjectsService,
} from '../../projects/services/factory-projects.service';
import type { FactoryIssueDetail } from '../../projects/types/factory-project';
import { JobLifecycleService } from './job-lifecycle.service';
import { JobsQueryService } from './jobs-query.service';
import { JobsService } from './jobs.service';
import { RunningWorkRegistry } from './running-work-registry.service';

describeWithFactoryDatabase('JobsService', 'jobs', (database) => {
  const projectId = faker.string.uuid();
  let isPublic = true;
  let labelAuthorized = true;
  let issue: FactoryIssueDetail | null;

  const issueFor = (overrides: Partial<FactoryIssueDetail> = {}) => ({
    number: 7,
    title: faker.lorem.sentence(),
    author: faker.internet.username(),
    labels: ['factory'],
    url: faker.internet.url(),
    updatedAt: faker.date.recent().toISOString(),
    open: true,
    pullRequest: false,
    ...overrides,
  });

  const build = () => {
    const publicCheck = async () => {
      if (!isPublic) throw new FactoryProjectNotPublicError();
    };
    const projects = {
      requirePublic: jest.fn(publicCheck),
      requireLinkedProject: jest.fn(async () => {
        await publicCheck();
        return {
          link: { label: 'factory' } as FactoryProjectLink,
          host: {},
        };
      }),
      issue: jest.fn(async () => issue),
      isLabelAuthorized: jest.fn(async () => labelAuthorized),
      linkedProject: jest.fn(async () => ({
        link: { owner: 'acme', repo: 'app' },
        host: { webUrl: 'https://github.com' },
      })),
    };
    const running = new RunningWorkRegistry();
    const service = new JobsService(
      projects as unknown as FactoryProjectsService,
      new JobLifecycleService(database().service),
      new JobsQueryService(database().service),
      running,
    );
    return { service, projects, running };
  };

  const seed = async (status: 'queued' | 'build' | 'gate' | 'paused') => {
    const [job] = await database()
      .db.insert(factoryJobs)
      .values(
        jobInsertFactory.build({
          projectId,
          status,
          waitReason:
            status === 'queued'
              ? 'waiting_for_slot'
              : status === 'paused'
                ? 'paused_by_human'
                : null,
        }),
      )
      .returning();
    return job;
  };

  const stored = async (id: string) =>
    (
      await database()
        .db.select()
        .from(factoryJobs)
        .where(eq(factoryJobs.id, id))
    )[0];

  beforeEach(() => {
    isPublic = true;
    labelAuthorized = true;
    issue = issueFor();
  });

  describe('create', () => {
    it('queues a job for an open labeled issue and records who started it', async () => {
      const { service } = build();

      const job = await service.create(projectId, 7);
      const detail = await service.get(job.id);

      expect(job).toMatchObject({
        projectId,
        issueNumber: 7,
        issueTitle: (issue as FactoryIssueDetail).title,
        status: 'queued',
        waitReason: 'waiting_for_slot',
        roundCount: 0,
      });
      expect(job).not.toHaveProperty('worktreePath');
      expect(detail.events).toMatchObject([
        { toStatus: 'queued', actor: 'human', reasonCode: 'created' },
      ]);
    });

    it.each([
      ['a missing issue', null, 404],
      ['a closed issue', 'closed', 422],
      ['a pull request', 'pr', 422],
      ['an issue without the label', 'nolabel', 422],
    ])('refuses %s', async (_name, kind, status) => {
      issue =
        kind === null
          ? null
          : kind === 'closed'
            ? issueFor({ open: false })
            : kind === 'pr'
              ? issueFor({ pullRequest: true })
              : issueFor({ labels: ['other'] });
      const { service } = build();

      await expect(service.create(projectId, 7)).rejects.toMatchObject({
        status,
      });
      expect(await database().db.select().from(factoryJobs)).toEqual([]);
    });

    it('refuses a second active job for the same issue', async () => {
      const { service } = build();
      await service.create(projectId, 7);

      await expect(service.create(projectId, 7)).rejects.toMatchObject({
        status: 409,
      });
    });

    it('refuses a project that is not public before asking GitHub or writing', async () => {
      isPublic = false;
      const { service, projects } = build();

      await expect(service.create(projectId, 7)).rejects.toBeInstanceOf(
        FactoryProjectNotPublicError,
      );
      expect(projects.issue).not.toHaveBeenCalled();
      expect(await database().db.select().from(factoryJobs)).toEqual([]);
    });

    it('refuses an issue whose label was added by someone without triage access', async () => {
      labelAuthorized = false;
      const { service } = build();

      await expect(service.create(projectId, 7)).rejects.toMatchObject({
        status: 422,
      });
      expect(await database().db.select().from(factoryJobs)).toEqual([]);
    });
  });

  describe('run', () => {
    it('records the request on a queued job and keeps it queued', async () => {
      const { service } = build();
      const job = await seed('queued');

      const requested = await service.run(job.id);
      const detail = await service.get(job.id);

      expect(requested.status).toBe('queued');
      expect((await stored(job.id)).runRequestedAt).toBeInstanceOf(Date);
      expect(detail.events.at(-1)).toMatchObject({
        actor: 'human',
        reasonCode: 'run_requested',
      });
    });

    it('takes a job that waits for Run back to waiting for a slot', async () => {
      const { service } = build();
      const [job] = await database()
        .db.insert(factoryJobs)
        .values(
          jobInsertFactory.build({ projectId, waitReason: 'awaiting_run' }),
        )
        .returning();

      const requested = await service.run(job.id);

      expect(requested).toMatchObject({
        status: 'queued',
        waitReason: 'waiting_for_slot',
      });
    });

    it('refuses a job that is not queued, and a second request in a row', async () => {
      const { service } = build();
      const working = await seed('build');
      const queued = await seed('queued');
      await service.run(queued.id);

      await expect(service.run(working.id)).rejects.toMatchObject({
        status: 409,
      });
      await expect(service.run(queued.id)).rejects.toMatchObject({
        status: 409,
      });
    });

    it('refuses a project that is no longer public', async () => {
      const { service } = build();
      const job = await seed('queued');
      isPublic = false;

      await expect(service.run(job.id)).rejects.toBeInstanceOf(
        FactoryProjectNotPublicError,
      );
      expect((await stored(job.id)).runRequestedAt).toBeNull();
    });
  });

  describe('reading', () => {
    it('lists a project newest first with round counts and hides the worktree path', async () => {
      const { service } = build();
      const older = await seed('build');
      const newer = await seed('queued');

      const jobs = await service.list(projectId);

      expect(jobs.map((job) => job.id)).toEqual([newer.id, older.id]);
      expect(JSON.stringify(jobs)).not.toContain('worktree');
    });

    it('reads nothing for a project that is no longer public', async () => {
      const { service } = build();
      const job = await seed('build');
      isPublic = false;

      await expect(service.list(projectId)).rejects.toBeInstanceOf(
        FactoryProjectNotPublicError,
      );
      await expect(service.get(job.id)).rejects.toBeInstanceOf(
        FactoryProjectNotPublicError,
      );
    });

    it('answers 404 for an unknown job', async () => {
      await expect(
        build().service.get(faker.string.uuid()),
      ).rejects.toMatchObject({
        status: 404,
      });
    });

    it('reports the cost of a job, in total and per step, from the usage ledger', async () => {
      const { service } = build();
      const job = await seed('build');
      const other = await seed('queued');
      const usage = (
        jobId: string,
        role: 'intake' | 'spec_writer',
        cost: string,
      ) => usageInsertFactory.build({ projectId, jobId, role, cost });
      await database()
        .db.insert(factoryUsage)
        .values([
          usage(job.id, 'intake', '0.100000'),
          usage(job.id, 'spec_writer', '0.250000'),
          usage(job.id, 'spec_writer', '0.050000'),
          usage(other.id, 'intake', '9.000000'),
        ]);
      await database()
        .db.insert(factoryArtifacts)
        .values({
          jobId: job.id,
          kind: 'spec',
          body: '# Spec',
          evidencePaths: ['src/a.ts'],
          filesLikelyTouched: ['src/b.ts'],
        });

      const detail = await service.get(job.id);
      const [listed] = (await service.list(projectId)).filter(
        (candidate) => candidate.id === job.id,
      );

      expect(detail.costUsd).toBeCloseTo(0.4, 6);
      expect(detail.job.costUsd).toBeCloseTo(0.4, 6);
      expect(listed.costUsd).toBeCloseTo(0.4, 6);
      expect(
        detail.stepCosts.map(({ role, calls, costUsd }) => ({
          role,
          calls,
          costUsd: Number(costUsd.toFixed(6)),
        })),
      ).toEqual([
        { role: 'intake', calls: 1, costUsd: 0.1 },
        { role: 'spec_writer', calls: 2, costUsd: 0.3 },
      ]);
      expect(detail.artifacts[0]).toMatchObject({
        evidencePaths: ['src/a.ts'],
        filesLikelyTouched: ['src/b.ts'],
      });
    });

    it('reports zero cost for a job with no calls', async () => {
      const { service } = build();
      const job = await seed('queued');

      const detail = await service.get(job.id);

      expect(detail.costUsd).toBe(0);
      expect(detail.stepCosts).toEqual([]);
    });
  });

  describe('pause, resume, and reject', () => {
    it('pauses a working job, stops its running work, and resumes it waiting for a slot', async () => {
      const { service, running } = build();
      const job = await seed('build');
      const worktreePath = faker.system.directoryPath();
      await database()
        .db.update(factoryJobs)
        .set({ worktreePath })
        .where(eq(factoryJobs.id, job.id));
      const controller = running.register(job.id);

      const paused = await service.pause(job.id);
      expect(paused).toMatchObject({ status: 'paused' });
      expect((await stored(job.id)).waitReason).toBe('paused_by_human');
      expect(controller.signal.aborted).toBe(true);

      const resumed = await service.resume(job.id);
      expect(resumed).toMatchObject({
        status: 'queued',
        waitReason: 'waiting_for_slot',
      });
      expect((await stored(job.id)).worktreePath).toBe(worktreePath);
    });

    it('resumes a job paused during its gate as queued, since the run was abandoned', async () => {
      const { service } = build();
      const job = await seed('gate');

      await service.pause(job.id);
      await service.resume(job.id);

      expect(await stored(job.id)).toMatchObject({
        status: 'queued',
        waitReason: 'waiting_for_slot',
      });
    });

    it('resumes a job that was paused again with a different reason', async () => {
      const { service } = build();
      const job = await seed('build');
      await new JobLifecycleService(database().service).transition(job.id, {
        to: 'paused',
        waitReason: 'project_not_public',
        actor: 'system',
        reasonCode: 'project_not_public',
      });

      await service.pause(job.id);
      await service.resume(job.id);

      expect(await stored(job.id)).toMatchObject({
        status: 'queued',
        waitReason: 'waiting_for_slot',
      });
    });

    it('resumes a queued job that was paused as queued again', async () => {
      const { service } = build();
      const job = await seed('queued');

      await service.pause(job.id);
      await service.resume(job.id);

      expect(await stored(job.id)).toMatchObject({
        status: 'queued',
        waitReason: 'waiting_for_slot',
      });
    });

    it('refuses to resume a job that is not paused, or when the project is private', async () => {
      const { service } = build();
      const working = await seed('build');
      const paused = await seed('paused');

      await expect(service.resume(working.id)).rejects.toMatchObject({
        status: 409,
      });
      isPublic = false;
      await expect(service.resume(paused.id)).rejects.toBeInstanceOf(
        FactoryProjectNotPublicError,
      );
      expect((await stored(paused.id)).status).toBe('paused');
    });

    it('rejects a job with a reason, stops its work, and ends it', async () => {
      const { service, running } = build();
      const job = await seed('build');
      const controller = running.register(job.id);

      const rejected = await service.reject(job.id, '  not worth building  ');
      const detail = await service.get(job.id);

      expect(rejected.status).toBe('rejected');
      expect(rejected.finishedAt).not.toBeNull();
      expect(controller.signal.aborted).toBe(true);
      expect(detail.events.at(-1)).toMatchObject({
        toStatus: 'rejected',
        actor: 'human',
        reasonCode: 'rejected_by_human',
        note: 'not worth building',
      });
    });

    it('still lets a human reject a job of a project that turned private', async () => {
      const { service } = build();
      const job = await seed('build');
      isPublic = false;

      await expect(service.reject(job.id, 'privacy')).resolves.toMatchObject({
        status: 'rejected',
      });
    });

    it('refuses to pause or reject a job that has already ended', async () => {
      const { service } = build();
      const job = await seed('build');
      await service.reject(job.id, 'done');

      await expect(service.pause(job.id)).rejects.toMatchObject({
        status: 409,
      });
      await expect(service.reject(job.id, 'again')).rejects.toMatchObject({
        status: 409,
      });
    });
  });

  describe('pull request and resuming a stopped build loop', () => {
    it('links the pull request through the repository host once one is opened', async () => {
      const { service } = build();
      const job = await seed('build');
      expect((await service.get(job.id)).prUrl).toBeNull();

      await database()
        .db.update(factoryJobs)
        .set({ prNumber: 12 })
        .where(eq(factoryJobs.id, job.id));

      expect((await service.get(job.id)).prUrl).toBe(
        'https://github.com/acme/app/pull/12',
      );
    });

    const stop = async (
      waitReason: 'round_limit' | 'budget_reached',
      roundLimit: number | null,
    ) => {
      const [job] = await database()
        .db.insert(factoryJobs)
        .values(
          jobInsertFactory.build({
            projectId,
            status: 'needs_human',
            waitReason,
            roundLimit,
            settingsSnapshot: { maxRounds: 2 } as never,
          }),
        )
        .returning();
      return job;
    };

    it('gives a job stopped at the round limit a fresh allowance of rounds', async () => {
      const { service } = build();
      const job = await stop('round_limit', 3);

      await expect(service.resume(job.id)).resolves.toMatchObject({
        status: 'build',
        waitReason: null,
      });
      expect((await stored(job.id)).roundLimit).toBe(5);
    });

    it('keeps the round allowance for another reason to stop', async () => {
      const { service } = build();
      const job = await stop('budget_reached', 3);

      await service.resume(job.id);

      expect((await stored(job.id)).roundLimit).toBe(3);
    });

    it('does not resume a job that never reached the build loop', async () => {
      const { service } = build();
      const job = await stop('budget_reached', null);

      await expect(service.resume(job.id)).rejects.toMatchObject({
        status: 409,
      });
    });
  });
});
