import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { faker } from '@codebase-ai/shared-testing';
import { loadFactoryConfig } from '../../../config/factory-config';
import { factoryJobEvents } from '../../../database/schema/factory-job-events/table';
import { factoryJobs } from '../../../database/schema/factory-jobs/table';
import { factoryProjectSettings } from '../../../database/schema/factory-project-settings/table';
import { factoryProjects } from '../../../database/schema/factory-projects/table';
import type { JobStatus } from '../../../database/schema/shared/values';
import {
  jobInsertFactory,
  projectLinkFactory,
} from '../../../../testing/factories/job.factory';
import { describeWithFactoryDatabase } from '../../../../testing/factory-test-database';
import { roleSnapshots } from '../../../../testing/factories/job-snapshot.factory';
import type { JobGateService } from '../../gate/services/job-gate.service';
import { JobLifecycleService } from '../../jobs/services/job-lifecycle.service';
import { JobWorktreeStore } from '../../jobs/services/job-worktree-store.service';
import { JobsQueryService } from '../../jobs/services/jobs-query.service';
import { RunningWorkRegistry } from '../../jobs/services/running-work-registry.service';
import type { AssistantProjectsService } from '../../projects/services/assistant-projects.service';
import { FactoryProjectsService } from '../../projects/services/factory-projects.service';
import { ProjectSettingsService } from '../../settings/services/project-settings.service';
import type { WorktreeService } from '../../workspace/services/worktree.service';
import type { AgentPipelineService } from './agent-pipeline.service';
import { SchedulerService } from './scheduler.service';

interface PipelineStub {
  snapshotRoles: jest.Mock;
  launch: jest.Mock;
  resumeWork: jest.Mock;
  whenIdle: jest.Mock;
}

const pipelineStub = (): PipelineStub => ({
  snapshotRoles: jest.fn(async () => roleSnapshots('connection-1', 'model-1')),
  launch: jest.fn(),
  resumeWork: jest.fn(async () => undefined),
  whenIdle: jest.fn(async () => undefined),
});

interface Harness {
  scheduler: SchedulerService;
  running: RunningWorkRegistry;
  publicIds: Set<string>;
  assistant: { publicProjects: jest.Mock };
  worktrees: {
    prepareJobWorktree: jest.Mock;
    removeWorktree: jest.Mock;
    diskUsage: jest.Mock;
  };
  jobGate: {
    dispatchPending: jest.Mock;
    recoverInterrupted: jest.Mock;
  };
}

describeWithFactoryDatabase('SchedulerService', 'scheduler', (database) => {
  const token = faker.string.alphanumeric(40);

  const build = (
    options: {
      maxJobs?: number;
      disclosure?: boolean;
      unavailable?: boolean;
      pipeline?: PipelineStub;
    } = {},
  ): Harness => {
    const config = loadFactoryConfig({
      EXTERNAL_DISCLOSURE_ENABLED: String(options.disclosure ?? true),
      GITHUB_COM_TOKEN: token,
      FACTORY_MAX_CONCURRENT_JOBS: String(options.maxJobs ?? 2),
      FACTORY_WORK_DIR: join('work-root'),
    });
    const publicIds = new Set<string>();
    const assistant = {
      publicProjects: jest.fn(async () => {
        if (options.unavailable) throw new Error('unavailable');
        return [...publicIds].map((id) => ({ id, name: id, sources: [] }));
      }),
    };
    const projects = new FactoryProjectsService(
      config,
      database().service,
      assistant as unknown as AssistantProjectsService,
      {} as never,
    );
    const worktrees = {
      prepareJobWorktree: jest.fn(
        async (request: { jobId: string; branch: string }) => ({
          path: join('work-root', request.jobId),
          branch: request.branch,
          replaced: [] as string[],
        }),
      ),
      removeWorktree: jest.fn(async () => undefined),
      diskUsage: jest.fn(async () => 1234),
    };
    const jobGate = {
      dispatchPending: jest.fn(async () => undefined),
      recoverInterrupted: jest.fn(async () => undefined),
      whenIdle: async () => undefined,
    };
    const running = new RunningWorkRegistry();
    const scheduler = new SchedulerService(
      config,
      database().service,
      assistant as unknown as AssistantProjectsService,
      projects,
      new ProjectSettingsService(config, database().service, projects),
      new JobsQueryService(database().service),
      new JobLifecycleService(database().service),
      new JobWorktreeStore(database().service),
      running,
      worktrees as unknown as WorktreeService,
      jobGate as unknown as JobGateService,
      options.pipeline as unknown as AgentPipelineService | undefined,
    );
    return { scheduler, running, publicIds, assistant, worktrees, jobGate };
  };

  const link = async (
    harness: Harness,
    concurrency = 1,
    isPublic = true,
    autoStart = true,
  ) => {
    const [row] = await database()
      .db.insert(factoryProjects)
      .values(projectLinkFactory.build())
      .returning();
    await database().db.insert(factoryProjectSettings).values({
      assistantProjectId: row.assistantProjectId,
      concurrency,
      checksCommand: 'npm test',
      autoStart,
    });
    if (isPublic) harness.publicIds.add(row.assistantProjectId);
    return row.assistantProjectId;
  };

  const seed = async (
    projectId: string,
    status: JobStatus = 'queued',
    overrides: Partial<typeof factoryJobs.$inferInsert> = {},
  ) => {
    const waitReason =
      status === 'queued' ? ('waiting_for_slot' as const) : null;
    const [job] = await database()
      .db.insert(factoryJobs)
      .values(
        jobInsertFactory.build({ projectId, status, waitReason, ...overrides }),
      )
      .returning();
    return job;
  };

  const stateOf = async (jobId: string) => {
    const [job] = await database()
      .db.select()
      .from(factoryJobs)
      .where(eq(factoryJobs.id, jobId));
    return job;
  };

  const eventsOf = (jobId: string) =>
    database()
      .db.select()
      .from(factoryJobEvents)
      .where(eq(factoryJobEvents.jobId, jobId));

  const runTick = async (harness: Harness) => {
    await harness.scheduler.tick();
    await harness.scheduler.whenIdle();
  };

  it('starts a queued job in its own worktree and snapshots the settings', async () => {
    const harness = build();
    const projectId = await link(harness);
    const job = await seed(projectId, 'queued', {
      issueNumber: 12,
      issueTitle: 'Add search page',
    });

    await runTick(harness);

    const started = await stateOf(job.id);
    expect(started).toMatchObject({
      status: 'build',
      waitReason: null,
      branch: 'factory/12-add-search-page',
      diskUsageBytes: 1234,
      settingsSnapshot: {
        concurrency: 1,
        checksCommand: 'npm test',
        checkTimeoutSeconds: 900,
        worktreeRetentionHours: 24,
      },
    });
    expect(started.worktreePath).toContain(job.id);
    expect(started.startedAt).toBeInstanceOf(Date);
    expect(harness.worktrees.prepareJobWorktree).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId,
        jobId: job.id,
        baseBranch: 'main',
        token,
      }),
    );
    expect((await eventsOf(job.id)).map((event) => event.reasonCode)).toEqual([
      'started',
    ]);
  });

  it('holds a second job of a project at concurrency 1 and records the limit once', async () => {
    const harness = build({ maxJobs: 4 });
    const projectId = await link(harness, 1);
    const first = await seed(projectId);
    const second = await seed(projectId);

    await runTick(harness);
    await runTick(harness);

    expect((await stateOf(first.id)).status).toBe('build');
    expect(await stateOf(second.id)).toMatchObject({
      status: 'queued',
      waitReason: 'waiting_for_slot',
    });
    expect(await eventsOf(second.id)).toMatchObject([
      { reasonCode: 'held_by_limit', note: 'project concurrency limit (1)' },
    ]);
  });

  it('runs two issues of one project when its concurrency is 2', async () => {
    const harness = build({ maxJobs: 4 });
    const projectId = await link(harness, 2);
    const jobs = [await seed(projectId), await seed(projectId)];

    await runTick(harness);

    for (const job of jobs)
      expect((await stateOf(job.id)).status).toBe('build');
  });

  it('keeps two projects with two jobs each to the machine limit and splits it fairly', async () => {
    const harness = build({ maxJobs: 2 });
    const a = await link(harness, 2);
    const b = await link(harness, 2);
    const [a1, a2] = [await seed(a), await seed(a)];
    const [b1, b2] = [await seed(b), await seed(b)];

    await runTick(harness);

    expect((await stateOf(a1.id)).status).toBe('build');
    expect((await stateOf(b1.id)).status).toBe('build');
    for (const waiting of [a2, b2]) {
      expect(await stateOf(waiting.id)).toMatchObject({ status: 'queued' });
    }
    expect((await eventsOf(a2.id))[0].note).toBe('machine job limit (2)');
  });

  it('runs four jobs across two projects when the machine limit allows it', async () => {
    const harness = build({ maxJobs: 4 });
    const a = await link(harness, 2);
    const b = await link(harness, 2);
    const jobs = [await seed(a), await seed(a), await seed(b), await seed(b)];

    await runTick(harness);

    for (const job of jobs)
      expect((await stateOf(job.id)).status).toBe('build');
  });

  it('lets a project with one old job start before a busy project takes every slot', async () => {
    const harness = build({ maxJobs: 2 });
    const busy = await link(harness, 3);
    const quiet = await link(harness, 3);
    const busyJobs = [await seed(busy), await seed(busy), await seed(busy)];
    const quietJob = await seed(quiet);

    await runTick(harness);

    expect((await stateOf(busyJobs[0].id)).status).toBe('build');
    expect((await stateOf(quietJob.id)).status).toBe('build');
    expect((await stateOf(busyJobs[1].id)).status).toBe('queued');
  });

  it('never exceeds the limits across overlapping ticks while worktrees are still being prepared', async () => {
    const harness = build({ maxJobs: 2 });
    const projectId = await link(harness, 5);
    for (let index = 0; index < 4; index += 1) await seed(projectId);
    let active = 0;
    let peak = 0;
    harness.worktrees.prepareJobWorktree.mockImplementation(
      async (request: { jobId: string; branch: string }) => {
        active += 1;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, 50));
        active -= 1;
        return {
          path: join('work-root', request.jobId),
          branch: request.branch,
          replaced: [],
        };
      },
    );

    await harness.scheduler.tick();
    await harness.scheduler.tick();
    await harness.scheduler.whenIdle();
    await harness.scheduler.tick();
    await harness.scheduler.whenIdle();

    const rows = await database().db.select().from(factoryJobs);
    expect(rows.filter((row) => row.status === 'build')).toHaveLength(2);
    expect(peak).toBeLessThanOrEqual(2);
  });

  it('counts running jobs against the limits and never stops them when a limit drops', async () => {
    const harness = build({ maxJobs: 4 });
    const projectId = await link(harness, 2);
    const running = [
      await seed(projectId, 'build'),
      await seed(projectId, 'gate'),
    ];
    const waiting = await seed(projectId);
    await database()
      .db.update(factoryProjectSettings)
      .set({ concurrency: 1 })
      .where(eq(factoryProjectSettings.assistantProjectId, projectId));

    await runTick(harness);

    expect((await stateOf(running[0].id)).status).toBe('build');
    expect((await stateOf(running[1].id)).status).toBe('gate');
    expect((await stateOf(waiting.id)).status).toBe('queued');
    expect(harness.worktrees.prepareJobWorktree).not.toHaveBeenCalled();
  });

  it('waits on a project that is not public, pauses its running jobs, and resumes starting once it is public again', async () => {
    const harness = build();
    const projectId = await link(harness, 2, false);
    const queued = await seed(projectId);
    const working = await seed(projectId, 'build');
    const controller = harness.running.register(working.id);

    await runTick(harness);

    expect(await stateOf(queued.id)).toMatchObject({
      status: 'queued',
      waitReason: 'project_not_public',
    });
    expect(await stateOf(working.id)).toMatchObject({
      status: 'paused',
      waitReason: 'project_not_public',
    });
    expect(controller.signal.aborted).toBe(true);
    expect(harness.worktrees.prepareJobWorktree).not.toHaveBeenCalled();

    harness.publicIds.add(projectId);
    await runTick(harness);

    expect((await stateOf(queued.id)).status).toBe('build');
    expect((await stateOf(working.id)).status).toBe('paused');
  });

  it('touches nothing when the public scopes cannot be read', async () => {
    const harness = build({ unavailable: true });
    const projectId = await link(harness, 1, false);
    const queued = await seed(projectId);
    const working = await seed(projectId, 'build');

    await runTick(harness);

    expect((await stateOf(queued.id)).waitReason).toBe('waiting_for_slot');
    expect((await stateOf(working.id)).status).toBe('build');
    expect(harness.jobGate.dispatchPending).not.toHaveBeenCalled();
  });

  it('does nothing at startup unless external disclosure is enabled', async () => {
    const harness = build({ disclosure: false });

    await harness.scheduler.onModuleInit();
    harness.scheduler.onModuleDestroy();

    expect(harness.assistant.publicProjects).not.toHaveBeenCalled();
  });

  it('recovers interrupted gates once, retrying on the next tick after a failure', async () => {
    const harness = build();
    harness.jobGate.recoverInterrupted
      .mockRejectedValueOnce(new Error('database not ready'))
      .mockResolvedValue(undefined);

    await harness.scheduler.onModuleInit();
    harness.scheduler.onModuleDestroy();
    await runTick(harness);
    await runTick(harness);

    expect(harness.jobGate.recoverInterrupted).toHaveBeenCalledTimes(2);
  });

  it('closes the jobs of a project that was unlinked', async () => {
    const harness = build();
    const projectId = faker.string.uuid();
    harness.publicIds.add(projectId);
    const job = await seed(projectId, 'build');

    await runTick(harness);

    expect(await stateOf(job.id)).toMatchObject({
      status: 'closed',
      waitReason: null,
    });
    expect((await eventsOf(job.id))[0].reasonCode).toBe('project_unlinked');
  });

  it('fails a job whose worktree cannot be prepared instead of leaving it stuck', async () => {
    const harness = build();
    const projectId = await link(harness);
    const job = await seed(projectId);
    harness.worktrees.prepareJobWorktree.mockRejectedValue(new Error('boom'));

    await runTick(harness);

    expect(await stateOf(job.id)).toMatchObject({ status: 'failed' });
    expect((await eventsOf(job.id))[0]).toMatchObject({
      reasonCode: 'worktree_failed',
      note: 'Worktree preparation failed',
    });
  });

  it('removes the worktree of a job paused while it was being prepared', async () => {
    const harness = build();
    const projectId = await link(harness);
    const job = await seed(projectId);
    harness.worktrees.prepareJobWorktree.mockImplementation(
      async (request: { jobId: string; branch: string }) => {
        await database()
          .db.update(factoryJobs)
          .set({ status: 'paused', waitReason: 'paused_by_human' })
          .where(eq(factoryJobs.id, request.jobId));
        return {
          path: join('work-root', request.jobId),
          branch: request.branch,
          replaced: [],
        };
      },
    );

    await runTick(harness);

    expect((await stateOf(job.id)).status).toBe('paused');
    expect(harness.worktrees.removeWorktree).toHaveBeenCalledWith(
      projectId,
      expect.stringContaining(job.id),
    );
  });

  it('holds a resumed job until a slot is free, then continues in its own worktree', async () => {
    const harness = build({ maxJobs: 4 });
    const projectId = await link(harness, 1);
    const running = await seed(projectId, 'build');
    const worktreePath = join('work-root', faker.string.uuid());
    const resumed = await seed(projectId, 'queued', {
      branch: 'factory/3-resume',
      worktreePath,
    });

    await runTick(harness);

    expect(await stateOf(resumed.id)).toMatchObject({
      status: 'queued',
      waitReason: 'waiting_for_slot',
    });

    await database()
      .db.update(factoryJobs)
      .set({ status: 'rejected', waitReason: null })
      .where(eq(factoryJobs.id, running.id));
    await runTick(harness);

    expect(await stateOf(resumed.id)).toMatchObject({
      status: 'build',
      waitReason: null,
      worktreePath,
      branch: 'factory/3-resume',
    });
    expect(harness.worktrees.prepareJobWorktree).not.toHaveBeenCalled();
    expect(harness.worktrees.removeWorktree).not.toHaveBeenCalled();
  });

  it('forgets the worktree of an earlier job of the same issue once it is replaced', async () => {
    const harness = build();
    const projectId = await link(harness);
    const earlier = await seed(projectId, 'rejected', {
      issueNumber: 5,
      finishedAt: new Date(),
    });
    await database()
      .db.update(factoryJobs)
      .set({ worktreePath: join('work-root', `job-${earlier.id}`) })
      .where(eq(factoryJobs.id, earlier.id));
    const job = await seed(projectId, 'queued', { issueNumber: 5 });
    harness.worktrees.prepareJobWorktree.mockImplementation(
      async (request: { jobId: string; branch: string }) => ({
        path: join('work-root', `job-${request.jobId}`),
        branch: request.branch,
        replaced: [join('work-root', `job-${earlier.id}`)],
      }),
    );

    await runTick(harness);

    expect((await stateOf(job.id)).status).toBe('build');
    expect((await stateOf(earlier.id)).worktreePath).toBeNull();
  });

  it('removes a finished job worktree only after its retention', async () => {
    const harness = build();
    const projectId = await link(harness);
    const hours = 60 * 60 * 1000;
    const snapshot = {
      concurrency: 1,
      checksCommand: 'npm test',
      checkTimeoutSeconds: 900,
      checkEnvironment: {},
      protectedPaths: [],
      worktreeRetentionHours: 24,
    };
    const expired = await seed(projectId, 'rejected', {
      worktreePath: join('work-root', 'expired'),
      settingsSnapshot: snapshot,
      finishedAt: new Date(Date.now() - 25 * hours),
    });
    const retained = await seed(projectId, 'rejected', {
      worktreePath: join('work-root', 'retained'),
      settingsSnapshot: snapshot,
      finishedAt: new Date(Date.now() - 1 * hours),
    });
    const immediate = await seed(projectId, 'failed', {
      worktreePath: join('work-root', 'immediate'),
      settingsSnapshot: { ...snapshot, worktreeRetentionHours: 0 },
      finishedAt: new Date(),
    });

    await runTick(harness);

    expect((await stateOf(expired.id)).worktreePath).toBeNull();
    expect((await stateOf(immediate.id)).worktreePath).toBeNull();
    expect((await stateOf(retained.id)).worktreePath).not.toBeNull();
    expect(harness.worktrees.removeWorktree).toHaveBeenCalledTimes(2);
  });

  describe('with the agents', () => {
    it('stores every role in the job snapshot, starts at intake, and launches the agents', async () => {
      const pipeline = pipelineStub();
      const harness = build({ pipeline });
      const projectId = await link(harness);
      const job = await seed(projectId);

      await runTick(harness);

      const started = await stateOf(job.id);
      expect(started.status).toBe('intake');
      expect(started.settingsSnapshot?.roles).toEqual(
        roleSnapshots('connection-1', 'model-1'),
      );
      expect(pipeline.launch).toHaveBeenCalledWith(job.id);
      expect(pipeline.resumeWork).toHaveBeenCalled();
    });

    it('keeps the roles a job started with when the settings change later', async () => {
      const pipeline = pipelineStub();
      const harness = build({ pipeline });
      const projectId = await link(harness);
      const job = await seed(projectId);
      await runTick(harness);
      const before = (await stateOf(job.id)).settingsSnapshot;

      pipeline.snapshotRoles.mockResolvedValue(
        roleSnapshots('connection-2', 'model-2'),
      );
      await database()
        .db.update(factoryProjectSettings)
        .set({ defaultConnectionId: 'connection-2', defaultModel: 'model-2' })
        .where(eq(factoryProjectSettings.assistantProjectId, projectId));
      await runTick(harness);

      expect((await stateOf(job.id)).settingsSnapshot).toEqual(before);
    });

    it('leaves a job queued until Run when autoStart is off, without using a slot', async () => {
      const pipeline = pipelineStub();
      const harness = build({ pipeline, maxJobs: 1 });
      const projectId = await link(harness, 2, true, false);
      const waiting = await seed(projectId);
      const requested = await seed(projectId, 'queued', {
        runRequestedAt: new Date(),
      });

      await runTick(harness);

      expect(await stateOf(waiting.id)).toMatchObject({
        status: 'queued',
        waitReason: 'awaiting_run',
      });
      expect((await eventsOf(waiting.id))[0]).toMatchObject({
        reasonCode: 'awaiting_run',
      });
      expect((await stateOf(requested.id)).status).toBe('intake');
      expect(pipeline.launch).toHaveBeenCalledTimes(1);
      expect(pipeline.launch).toHaveBeenCalledWith(requested.id);
    });

    it.each([
      ['intake', 'intake'],
      ['spec', 'spec'],
      ['build', 'build'],
    ] as const)(
      'continues a job paused in %s at %s after a resume',
      async (pausedIn, expected) => {
        const pipeline = pipelineStub();
        const harness = build({ pipeline });
        const projectId = await link(harness);
        const job = await seed(projectId, 'queued', {
          branch: 'factory/3-resume',
          worktreePath: join('work-root', 'resumed'),
        });
        await database().db.insert(factoryJobEvents).values({
          jobId: job.id,
          fromStatus: pausedIn,
          toStatus: 'paused',
          waitReason: 'paused_by_human',
          actor: 'human',
          reasonCode: 'paused_by_human',
        });

        await runTick(harness);

        expect((await stateOf(job.id)).status).toBe(expected);
        expect(pipeline.launch).toHaveBeenCalledTimes(
          expected === 'build' ? 0 : 1,
        );
      },
    );
  });
});
