import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { asc, eq } from 'drizzle-orm';
import { faker } from '@codebase-ai/shared-testing';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import { factoryJobEvents } from '../../../database/schema/factory-job-events/table';
import { factoryJobs } from '../../../database/schema/factory-jobs/table';
import { factoryRounds } from '../../../database/schema/factory-rounds/table';
import { jobInsertFactory } from '../../../../testing/factories/job.factory';
import { jobSnapshotFactory } from '../../../../testing/factories/job-snapshot.factory';
import {
  configWithConnections,
  modelConnectionFactory,
} from '../../../../testing/factories/model-connection.factory';
import { describeWithFactoryDatabase } from '../../../../testing/factory-test-database';
import {
  git,
  makeTempDir,
  removeDir,
  TestRemote,
  writeRepoFile,
} from '../../../../testing/git-fixtures';
import { BudgetReachedError } from '../../agents/errors/budget-reached.error';
import type { BuilderRunInput } from '../../agents/services/builder.service';
import { JobStateConflictError } from '../../jobs/errors/job-state-conflict.error';
import { JobLifecycleService } from '../../jobs/services/job-lifecycle.service';
import { JobsQueryService } from '../../jobs/services/jobs-query.service';
import { RunningWorkRegistry } from '../../jobs/services/running-work-registry.service';
import { ProviderRateLimitedError } from '../../models/errors/provider-rate-limited.error';
import { ProviderUnavailableError } from '../../models/errors/provider-unavailable.error';
import { ModelsService } from '../../models/services/models.service';
import { RoutingService } from '../../review/services/routing.service';
import { RunnerUnavailableError } from '../../runner/errors/runner-unavailable.error';
import { GitService } from '../../workspace/services/git.service';
import { JobBranchService } from '../../workspace/services/job-branch.service';
import { ProjectLockService } from '../../workspace/services/project-lock.service';
import { WorktreeService } from '../../workspace/services/worktree.service';
import { BuildLoopService } from './build-loop.service';
import { PullRequestService } from './pull-request.service';

describeWithFactoryDatabase('BuildLoopService', 'loop', (database) => {
  // Every test clones, rebases, and pushes through real git, which is slow while all projects run their tests at once.
  jest.setTimeout(240_000);
  let root: string;
  let remote: TestRemote;
  const projectId = faker.string.uuid();
  const connection = modelConnectionFactory.build();

  type BuilderBehavior = (input: BuilderRunInput) => Promise<{
    exit: 'completed' | 'max_turns' | 'timeout' | 'error' | 'policy_violation';
    aborted: boolean;
    violations: never[];
  }>;

  const setup = async (
    options: {
      roundLimit?: number;
      status?: 'build' | 'review';
      builder?: BuilderBehavior;
      review?: (
        kinds: string[],
      ) => Array<{ kind: string; verdict: 'PASS' | 'CHANGES' }>;
    } = {},
  ) => {
    const config = {
      ...configWithConnections([connection]),
      workDir: join(root, 'work'),
    };
    const gitService = new GitService(config);
    const locks = new ProjectLockService();
    const worktrees = new WorktreeService(config, gitService, locks);
    const branches = new JobBranchService(gitService, worktrees, locks);
    const host = {
      ...config.githubHosts[0],
      webUrl: pathToFileURL(join(root, 'hosts')).href,
      token: 'host-token',
      available: true,
    };
    const link = {
      owner: 'acme',
      repo: 'app',
      baseBranch: 'main',
      label: 'factory',
    };
    const remoteUrl = pathToFileURL(remote.path).href;
    const { path } = await worktrees.prepareJobWorktree({
      projectId,
      remoteUrl,
      token: 't',
      baseBranch: 'main',
      jobId: 'job-a',
      branch: 'factory/1-feature',
    });
    const [job] = await database()
      .db.insert(factoryJobs)
      .values(
        jobInsertFactory.build({
          projectId,
          status: options.status ?? 'build',
          waitReason: null,
          risk: 'low',
          surfaces: [],
          branch: 'factory/1-feature',
          worktreePath: path,
          roundLimit: options.roundLimit ?? 3,
          settingsSnapshot: jobSnapshotFactory.build({
            maxRounds: 3,
            checksCommand: 'npm test',
          }),
        }),
      )
      .returning();
    const lifecycle = new JobLifecycleService(database().service);
    const queries = new JobsQueryService(database().service);
    const github = {
      findPullRequest: jest.fn(async (...args: unknown[]) => {
        void args;
        return null as { number: number; nodeId: string; url: string } | null;
      }),
      createPullRequest: jest.fn(async (...args: unknown[]) => {
        void args;
        return {
          number: 5,
          nodeId: 'PR_1',
          url: 'https://github.com/acme/app/pull/5',
        };
      }),
      markPullRequestReady: jest.fn(async (...args: unknown[]) => {
        void args;
      }),
      addLabels: jest.fn(async (...args: unknown[]) => {
        void args;
      }),
    };
    const builderCalls: BuilderRunInput[] = [];
    const builder = {
      run: jest.fn(async (input: BuilderRunInput) => {
        builderCalls.push(input);
        if (options.builder) return options.builder(input);
        writeRepoFile(
          path,
          `src/round-${input.round.roundNumber}.ts`,
          `export const r = ${input.round.roundNumber};\n`,
        );
        await branches.commitAll(path, `round ${input.round.roundNumber}`, {
          name: 'F',
          email: 'f@example.test',
        });
        await database()
          .db.update(factoryRounds)
          .set({
            builderExit: 'completed',
            headSha: await branches.headSha(path),
          })
          .where(eq(factoryRounds.id, input.round.id));
        return {
          exit: 'completed' as const,
          aborted: false,
          violations: [] as never[],
        };
      }),
    };
    const reviewers = {
      review: jest.fn(async (_job: unknown, _round: unknown, kinds: string[]) =>
        (
          options.review ??
          ((k: string[]) =>
            k.map((kind) => ({ kind, verdict: 'PASS' as const })))
        )(kinds),
      ),
    };
    const jobGate = { request: jest.fn(async () => undefined) };
    const models = new ModelsService(config, database().service, {
      'anthropic-messages': { complete: jest.fn() },
      'openai-chat': { complete: jest.fn() },
    });
    const pullRequests = new PullRequestService(
      config,
      database().service,
      github as never,
      branches,
      lifecycle,
    );
    const running = new RunningWorkRegistry();
    const loop = new BuildLoopService(
      config,
      database().service,
      { linkedProject: jest.fn(async () => ({ link, host })) } as never,
      builder as never,
      reviewers as never,
      new RoutingService(),
      pullRequests,
      worktrees,
      branches,
      models,
      lifecycle,
      queries,
      running,
      jobGate as never,
    );
    return {
      loop,
      job,
      path,
      builder,
      builderCalls,
      github,
      reviewers,
      jobGate,
      branches,
      running,
      models,
    };
  };

  const state = async (jobId: string) => {
    const [row] = await database()
      .db.select()
      .from(factoryJobs)
      .where(eq(factoryJobs.id, jobId));
    return row;
  };
  const rounds = (jobId: string) =>
    database()
      .db.select()
      .from(factoryRounds)
      .where(eq(factoryRounds.jobId, jobId))
      .orderBy(asc(factoryRounds.roundNumber));
  const events = (jobId: string) =>
    database()
      .db.select()
      .from(factoryJobEvents)
      .where(eq(factoryJobEvents.jobId, jobId))
      .orderBy(asc(factoryJobEvents.createdAt));
  const runLoop = async (context: Awaited<ReturnType<typeof setup>>) => {
    context.loop.launch(context.job.id);
    await context.loop.whenIdle();
  };

  beforeEach(() => {
    root = makeTempDir();
    remote = new TestRemote(
      root,
      { 'src/app.ts': 'export {};\n' },
      'hosts/acme/app.git',
    );
  });
  afterEach(() => removeDir(root));

  describe('building', () => {
    it('opens the first round, runs the builder, pushes the branch, opens a draft pull request, and asks for the gate', async () => {
      const context = await setup();

      await runLoop(context);

      const [round] = await rounds(context.job.id);
      expect(round).toMatchObject({
        roundNumber: 1,
        trigger: 'initial',
        builderExit: 'completed',
      });
      expect(context.builderCalls[0]).toMatchObject({
        trigger: 'initial',
        findings: '',
        baseBranch: 'main',
      });
      expect(
        git(remote.path, 'rev-parse', 'refs/heads/factory/1-feature').trim(),
      ).toBe(round.headSha);
      expect(context.github.createPullRequest).toHaveBeenCalledTimes(1);
      expect(context.github.createPullRequest.mock.calls[0][3]).toMatchObject({
        head: 'factory/1-feature',
        base: 'main',
        draft: true,
        body: expect.stringContaining(`Closes #${context.job.issueNumber}`),
      });
      expect(await state(context.job.id)).toMatchObject({
        prNumber: 5,
        prNodeId: 'PR_1',
      });
      expect(context.jobGate.request).toHaveBeenCalledWith(
        context.job.id,
        'builder',
      );
    });

    it('does not open a second pull request on a later round', async () => {
      const context = await setup();
      await runLoop(context);
      await database()
        .db.update(factoryRounds)
        .set({ gateResult: 'pass', finishedAt: new Date() })
        .where(eq(factoryRounds.jobId, context.job.id));

      await runLoop(context);

      expect(context.github.createPullRequest).toHaveBeenCalledTimes(1);
      expect(await rounds(context.job.id)).toHaveLength(2);
    });

    it('adopts a pull request that already exists for the branch', async () => {
      const context = await setup();
      context.github.findPullRequest.mockResolvedValueOnce({
        number: 9,
        nodeId: 'PR_9',
        url: 'x',
      } as never);

      await runLoop(context);

      expect(context.github.createPullRequest).not.toHaveBeenCalled();
      expect(await state(context.job.id)).toMatchObject({ prNumber: 9 });
    });

    it('starts the next round from the failed gate report', async () => {
      const context = await setup();
      const [first] = await database()
        .db.insert(factoryRounds)
        .values({
          jobId: context.job.id,
          roundNumber: 1,
          trigger: 'initial',
          builderExit: 'completed',
          gateResult: 'fail',
          finishedAt: new Date(),
        })
        .returning();
      await database().db.insert(factoryArtifacts).values({
        jobId: context.job.id,
        roundId: first.id,
        kind: 'checks',
        verdict: 'fail',
        body: '## Checks: Fail\n\nTest suite failed: 2 failing',
      });

      await runLoop(context);

      expect(context.builderCalls[0]).toMatchObject({ trigger: 'gate_failed' });
      expect(context.builderCalls[0].findings).toContain('2 failing');
      expect((await rounds(context.job.id))[1]).toMatchObject({
        roundNumber: 2,
        trigger: 'gate_failed',
      });
    });

    it('starts the next round from the reviewers findings', async () => {
      const context = await setup();
      const [first] = await database()
        .db.insert(factoryRounds)
        .values({
          jobId: context.job.id,
          roundNumber: 1,
          trigger: 'initial',
          builderExit: 'completed',
          gateResult: 'pass',
          finishedAt: new Date(),
        })
        .returning();
      await database()
        .db.insert(factoryArtifacts)
        .values([
          {
            jobId: context.job.id,
            roundId: first.id,
            kind: 'review_code',
            verdict: 'CHANGES',
            body: '## CHANGES\n\nMissing validation',
          },
          {
            jobId: context.job.id,
            roundId: first.id,
            kind: 'review_security',
            verdict: 'PASS',
            body: '## PASS',
          },
        ]);

      await runLoop(context);

      expect(context.builderCalls[0]).toMatchObject({ trigger: 'changes' });
      expect(context.builderCalls[0].findings).toContain('Missing validation');
      expect(context.builderCalls[0].findings).not.toContain('## PASS');
    });

    it('asks a builder to resolve a conflict with the base branch and counts that round', async () => {
      const context = await setup();
      writeRepoFile(context.path, 'src/app.ts', 'export const mine = 1;\n');
      await context.branches.commitAll(context.path, 'mine', {
        name: 'F',
        email: 'f@example.test',
      });
      remote.commit(
        { 'src/app.ts': 'export const theirs = 2;\n' },
        'conflicting',
      );

      await runLoop(context);

      expect(context.builderCalls[0]).toMatchObject({ trigger: 'conflict' });
      expect(context.builderCalls[0].findings).toContain('rebases cleanly');
      expect((await rounds(context.job.id))[0].trigger).toBe('conflict');
    });

    it('rebases onto new commits of the base branch before a round', async () => {
      const context = await setup();
      remote.commit({ 'later.txt': 'later' }, 'base moved');

      await runLoop(context);

      expect(git(context.path, 'log', '--format=%s').split('\n')).toContain(
        'base moved',
      );
    });

    it('moves to needs_human at the round limit and marks the pull request ready with the label', async () => {
      const context = await setup({ roundLimit: 1 });
      await database()
        .db.update(factoryJobs)
        .set({ prNumber: 5, prNodeId: 'PR_1' })
        .where(eq(factoryJobs.id, context.job.id));
      await database().db.insert(factoryRounds).values({
        jobId: context.job.id,
        roundNumber: 1,
        trigger: 'initial',
        builderExit: 'completed',
        gateResult: 'fail',
        finishedAt: new Date(),
      });

      await runLoop(context);

      expect(await state(context.job.id)).toMatchObject({
        status: 'needs_human',
        waitReason: 'round_limit',
      });
      expect(context.builder.run).not.toHaveBeenCalled();
      expect(context.github.markPullRequestReady).toHaveBeenCalledWith(
        expect.anything(),
        'PR_1',
      );
      expect(context.github.addLabels).toHaveBeenCalledWith(
        expect.anything(),
        'acme',
        'app',
        5,
        ['factory:needs-human'],
      );
    });

    it.each([
      ['timeout', 'runtime_limit', 'runtime_timeout'],
      ['max_turns', 'runtime_limit', 'runtime_max_turns'],
      ['error', 'provider_unavailable', 'runtime_error'],
    ] as const)(
      'stops as needs_human when the runtime ends with %s',
      async (exit, waitReason, reasonCode) => {
        const context = await setup({
          builder: async (input) => {
            await database()
              .db.update(factoryRounds)
              .set({ builderExit: exit })
              .where(eq(factoryRounds.id, input.round.id));
            return { exit, aborted: false, violations: [] };
          },
        });

        await runLoop(context);

        expect(await state(context.job.id)).toMatchObject({
          status: 'needs_human',
          waitReason,
        });
        expect((await events(context.job.id)).at(-1)).toMatchObject({
          reasonCode,
          actor: 'builder',
        });
        expect((await rounds(context.job.id))[0].finishedAt).not.toBeNull();
        expect(context.jobGate.request).not.toHaveBeenCalled();
        expect(context.github.createPullRequest).not.toHaveBeenCalled();
      },
    );

    it('does nothing more when the job was stopped during the run', async () => {
      const context = await setup({
        builder: async () => ({ exit: 'error', aborted: true, violations: [] }),
      });

      await runLoop(context);

      expect(await state(context.job.id)).toMatchObject({
        status: 'build',
        waitReason: null,
      });
      expect(context.jobGate.request).not.toHaveBeenCalled();
    });

    it('reruns the builder of a round that was interrupted instead of opening another', async () => {
      const context = await setup();
      await database()
        .db.insert(factoryRounds)
        .values({ jobId: context.job.id, roundNumber: 1, trigger: 'initial' });

      await runLoop(context);

      expect(await rounds(context.job.id)).toHaveLength(1);
      expect(context.builder.run).toHaveBeenCalledTimes(1);
    });

    it('goes straight to publishing and the gate when the builder already finished the round', async () => {
      const context = await setup();
      await database().db.insert(factoryRounds).values({
        jobId: context.job.id,
        roundNumber: 1,
        trigger: 'initial',
        builderExit: 'completed',
      });

      await runLoop(context);

      expect(context.builder.run).not.toHaveBeenCalled();
      expect(context.jobGate.request).toHaveBeenCalledTimes(1);
    });
  });

  describe('failures', () => {
    const failing = (error: Error) => ({
      builder: async () => {
        throw error;
      },
    });

    it.each([
      [new ProviderUnavailableError(), 'needs_human', 'provider_unavailable'],
      [new RunnerUnavailableError(), 'needs_human', 'runner_unavailable'],
      [new BudgetReachedError(), 'needs_human', 'budget_reached'],
    ] as const)(
      'maps %s to needs_human %s',
      async (error, status, waitReason) => {
        const context = await setup(failing(error));

        await runLoop(context);

        expect(await state(context.job.id)).toMatchObject({
          status,
          waitReason,
        });
      },
    );

    it('waits on a rate limit in the same status and resumes once the connection is free', async () => {
      const context = await setup(
        failing(new ProviderRateLimitedError(60_000)),
      );

      await runLoop(context);

      expect(await state(context.job.id)).toMatchObject({
        status: 'build',
        waitReason: 'provider_rate_limited',
      });
    });

    it('pauses a job whose project is no longer shared', async () => {
      const { ProjectNotPublicError } = await import(
        '../../agents/errors/project-not-public.error'
      );
      const context = await setup(failing(new ProjectNotPublicError()));

      await runLoop(context);

      expect(await state(context.job.id)).toMatchObject({
        status: 'paused',
        waitReason: 'project_not_public',
      });
    });

    it('fails the job on an error it cannot classify, without echoing the message', async () => {
      const context = await setup(failing(new Error('secret-detail')));

      await runLoop(context);

      const job = await state(context.job.id);
      expect(job.status).toBe('failed');
      expect(JSON.stringify(await events(context.job.id))).not.toContain(
        'secret-detail',
      );
    });
  });

  describe('reviewing', () => {
    const passedRound = async (context: Awaited<ReturnType<typeof setup>>) => {
      await database().db.insert(factoryRounds).values({
        jobId: context.job.id,
        roundNumber: 1,
        trigger: 'initial',
        builderExit: 'completed',
        gateResult: 'pass',
        finishedAt: new Date(),
      });
    };

    it('moves to awaiting_merge when every routed reviewer passes', async () => {
      const context = await setup({ status: 'review' });
      await passedRound(context);

      await runLoop(context);

      expect(context.reviewers.review.mock.calls[0][2]).toEqual(['code']);
      expect(await state(context.job.id)).toMatchObject({
        status: 'awaiting_merge',
        waitReason: 'awaiting_merge',
      });
      expect(context.github.markPullRequestReady).not.toHaveBeenCalled();
    });

    it('routes by risk and surfaces from intake', async () => {
      const context = await setup({ status: 'review' });
      await passedRound(context);
      await database()
        .db.update(factoryJobs)
        .set({ risk: 'high', surfaces: ['ui'] })
        .where(eq(factoryJobs.id, context.job.id));

      await runLoop(context);

      expect(context.reviewers.review.mock.calls[0][2]).toEqual([
        'code',
        'ux',
        'ui',
        'security',
      ]);
    });

    it('returns to build when any reviewer asks for changes', async () => {
      const context = await setup({
        status: 'review',
        review: () => [
          { kind: 'code', verdict: 'PASS' },
          { kind: 'security', verdict: 'CHANGES' },
        ],
      });
      await passedRound(context);

      await runLoop(context);

      expect(await state(context.job.id)).toMatchObject({
        status: 'build',
        waitReason: null,
      });
      expect((await events(context.job.id)).at(-1)).toMatchObject({
        reasonCode: 'changes_requested',
        note: 'security',
      });
    });

    it('does nothing for a review whose gate has not passed', async () => {
      const context = await setup({ status: 'review' });

      await runLoop(context);

      expect(context.reviewers.review).not.toHaveBeenCalled();
      expect(await state(context.job.id)).toMatchObject({ status: 'review' });
    });
  });

  describe('picking up work', () => {
    it('launches only loop-managed jobs in build or review, once each', async () => {
      const context = await setup();
      const managed = await state(context.job.id);
      const legacy = { ...managed, id: faker.string.uuid(), roundLimit: null };
      const gating = { ...managed, id: faker.string.uuid(), status: 'gate' };
      const limited = {
        ...managed,
        id: faker.string.uuid(),
        waitReason: 'provider_rate_limited',
      };
      const launch = jest
        .spyOn(context.loop, 'launch')
        .mockImplementation(() => undefined);

      await context.loop.resumeWork([
        managed,
        legacy,
        gating,
        limited,
      ] as never);

      expect(launch.mock.calls.map(([id]) => id)).toEqual([
        managed.id,
        limited.id,
      ]);
    });

    it('does not start a second run for a job that is already running', async () => {
      let release: () => void = () => undefined;
      const blocked = new Promise<void>((resolve) => {
        release = resolve;
      });
      const context = await setup({
        builder: async () => {
          await blocked;
          return { exit: 'error', aborted: true, violations: [] };
        },
      });

      context.loop.launch(context.job.id);
      for (
        let waited = 0;
        context.builder.run.mock.calls.length === 0 && waited < 60_000;
        waited += 100
      ) {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
      context.loop.launch(context.job.id);
      release();
      await context.loop.whenIdle();

      expect(context.builder.run).toHaveBeenCalledTimes(1);
    });
  });

  it('asks for the gate only after it has released the job, and ignores a job that changed meanwhile', async () => {
    const context = await setup();
    context.jobGate.request.mockImplementation(async () => {
      expect(context.running.has(context.job.id)).toBe(false);
      throw new JobStateConflictError();
    });

    await runLoop(context);

    expect(context.jobGate.request).toHaveBeenCalledTimes(1);
    expect(await state(context.job.id)).toMatchObject({ status: 'build' });
  });
});
