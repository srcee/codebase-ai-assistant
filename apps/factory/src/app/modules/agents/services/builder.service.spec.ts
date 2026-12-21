import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { faker } from '@codebase-ai/shared-testing';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import { factoryJobs } from '../../../database/schema/factory-jobs/table';
import { factoryRounds } from '../../../database/schema/factory-rounds/table';
import { factoryUsage } from '../../../database/schema/factory-usage/table';
import { jobInsertFactory } from '../../../../testing/factories/job.factory';
import { jobSnapshotFactory } from '../../../../testing/factories/job-snapshot.factory';
import {
  configWithConnections,
  modelConnectionFactory,
  modelFactory,
} from '../../../../testing/factories/model-connection.factory';
import { describeWithFactoryDatabase } from '../../../../testing/factory-test-database';
import {
  git,
  makeTempDir,
  removeDir,
  TestRemote,
  writeRepoFile,
} from '../../../../testing/git-fixtures';
import { ProviderRateLimitedError } from '../../models/errors/provider-rate-limited.error';
import { ProviderUnavailableError } from '../../models/errors/provider-unavailable.error';
import { ModelsService } from '../../models/services/models.service';
import { GitService } from '../../workspace/services/git.service';
import { JobBranchService } from '../../workspace/services/job-branch.service';
import { ProjectLockService } from '../../workspace/services/project-lock.service';
import { RepoIntegrityService } from '../../workspace/services/repo-integrity.service';
import { WorktreeService } from '../../workspace/services/worktree.service';
import { BudgetReachedError } from '../errors/budget-reached.error';
import { ProjectNotPublicError } from '../errors/project-not-public.error';
import type {
  AgentRuntime,
  AgentRuntimeRegistry,
  RuntimeRunInput,
  RuntimeRunResult,
} from '../types/agent-runtime';
import { BuilderService } from './builder.service';
import { JobMemoryService } from './job-memory.service';
import { RuntimeHomeService } from './runtime-home.service';

describeWithFactoryDatabase('BuilderService', 'builder', (database) => {
  let root: string;
  let remote: TestRemote;
  const projectId = faker.string.uuid();
  const model = modelFactory.build({
    pricesPerMillion: { input: 1, output: 2, cacheRead: 0, cacheWrite: 0 },
  });
  const connection = modelConnectionFactory.build({
    protocol: 'anthropic-messages',
    models: [model],
  });

  const result = (
    overrides: Partial<RuntimeRunResult> = {},
  ): RuntimeRunResult => ({
    summary: 'Added the feature.',
    usage: { input: 1000, output: 500, cacheRead: 0, cacheWrite: 0 },
    exitReason: 'completed',
    rateLimited: false,
    aborted: false,
    durationMs: 1234,
    outputBytes: 100,
    ...overrides,
  });

  const setup = async (
    options: {
      snapshot?: Parameters<typeof jobSnapshotFactory.build>[0];
      runtime?: (input: RuntimeRunInput) => Promise<RuntimeRunResult>;
      mint?: () => Promise<{ id: string; token: string } | null>;
    } = {},
  ) => {
    const config = {
      ...configWithConnections([connection]),
      workDir: join(root, 'work'),
      runnerMode: 'host' as const,
    };
    const gitService = new GitService(config);
    const locks = new ProjectLockService();
    const worktrees = new WorktreeService(config, gitService, locks);
    const branches = new JobBranchService(gitService, worktrees, locks);
    const integrity = new RepoIntegrityService(gitService, worktrees);
    const remoteUrl = remote.path;
    const { path } = await worktrees.prepareJobWorktree({
      projectId,
      remoteUrl,
      token: 'token',
      baseBranch: 'main',
      jobId: 'job-a',
      branch: 'factory/1-feature',
    });
    const [job] = await database()
      .db.insert(factoryJobs)
      .values(
        jobInsertFactory.build({
          projectId,
          status: 'build',
          waitReason: null,
          branch: 'factory/1-feature',
          worktreePath: path,
          settingsSnapshot: jobSnapshotFactory.build({
            defaultConnectionId: connection.id,
            defaultModel: model.id,
            roles: {
              ...jobSnapshotFactory.build().roles,
              builder: {
                connectionId: connection.id,
                model: model.id,
                promptVersion: 'builder-v1',
              },
            } as never,
            builderRuntime: null,
            runtimeTimeoutSeconds: 600,
            runtimeMaxTurns: 20,
            ...options.snapshot,
          }),
        }),
      )
      .returning();
    const [round] = await database()
      .db.insert(factoryRounds)
      .values({ jobId: job.id, roundNumber: 1 })
      .returning();
    await database()
      .db.insert(factoryArtifacts)
      .values({
        jobId: job.id,
        kind: 'spec',
        body: '# Spec\nAdd a feature in src/feature.ts',
        filesLikelyTouched: ['src/feature.ts'],
      });
    const runtime = jest.fn(options.runtime ?? (async () => result()));
    const fake: AgentRuntime = { id: 'claude-code', run: runtime };
    const registry: AgentRuntimeRegistry = {
      'claude-code': fake,
      codex: { id: 'codex', run: jest.fn() },
    };
    const tokens = {
      mint: jest.fn(
        options.mint ??
          (async () => ({ id: 'token-1', token: 'retrieval-secret' })),
      ),
      revoke: jest.fn(async () => undefined),
    };
    const homes = new RuntimeHomeService(config);
    const models = new ModelsService(config, database().service, {
      'anthropic-messages': { complete: jest.fn() },
      'openai-chat': { complete: jest.fn() },
    });
    const builder = new BuilderService(
      config,
      database().service,
      models,
      registry,
      homes,
      tokens as never,
      new JobMemoryService(database().service),
      branches,
      integrity,
      worktrees,
    );
    return { builder, job, round, path, runtime, tokens, remoteUrl, worktrees };
  };

  const run = (
    context: Awaited<ReturnType<typeof setup>>,
    overrides: Partial<Parameters<BuilderService['run']>[0]> = {},
  ) =>
    context.builder.run({
      job: context.job,
      round: context.round,
      baseBranch: 'main',
      remoteUrl: context.remoteUrl,
      trigger: 'initial',
      findings: '',
      signal: new AbortController().signal,
      ...overrides,
    });

  beforeEach(() => {
    root = makeTempDir();
    remote = new TestRemote(root, { 'src/app.ts': 'export {};\n' });
  });
  afterEach(() => removeDir(root));

  it('runs the runtime in the worktree, commits what it left, and records the round', async () => {
    const context = await setup({
      runtime: async (input) => {
        writeRepoFile(
          input.worktreePath,
          'src/feature.ts',
          'export const f = 1;\n',
        );
        return result();
      },
    });

    const outcome = await run(context);

    expect(outcome).toEqual({
      exit: 'completed',
      aborted: false,
      violations: [],
    });
    const input = context.runtime.mock.calls[0][0];
    expect(input.worktreePath).toBe(context.path);
    expect(input.connection.id).toBe(connection.id);
    expect(input.model).toBe(model.id);
    expect(input.limits).toMatchObject({ maxTurns: 20, timeoutMs: 600_000 });
    expect(input.instructions).toContain('Add a feature in src/feature.ts');
    expect(input.instructions).toContain('<<<SPEC id=');
    expect(git(context.path, 'log', '-1', '--format=%s').trim()).toBe(
      'factory: round 1 for issue #' + context.job.issueNumber,
    );
    const [round] = await database()
      .db.select()
      .from(factoryRounds)
      .where(eq(factoryRounds.id, context.round.id));
    expect(round).toMatchObject({
      builderExit: 'completed',
      changedPaths: ['src/feature.ts'],
      diffStats: { files: 1, additions: 1, deletions: 0 },
    });
    expect(round.headSha).toBe(git(context.path, 'rev-parse', 'HEAD').trim());
    const notes = (
      await database()
        .db.select()
        .from(factoryArtifacts)
        .where(eq(factoryArtifacts.kind, 'build_notes'))
    )[0];
    expect(notes).toMatchObject({ roundId: context.round.id });
    expect(notes.body).toContain('Added the feature.');
  });

  it('writes one ledger row from the runtime report with the cost at the configured prices', async () => {
    const context = await setup();

    await run(context);

    const [row] = await database().db.select().from(factoryUsage);
    expect(row).toMatchObject({
      role: 'builder',
      runtime: 'claude-code',
      connectionId: connection.id,
      outcome: 'ok',
      inputTokens: 1000,
      outputTokens: 500,
      round: 1,
      costEstimated: false,
    });
    expect(Number(row.cost)).toBeCloseTo((1000 * 1 + 500 * 2) / 1_000_000, 6);
  });

  it('records a run without a usage report as an estimated error', async () => {
    const context = await setup({
      runtime: async () => result({ usage: null, outputBytes: 4000 }),
    });

    await run(context);

    const [row] = await database().db.select().from(factoryUsage);
    expect(row).toMatchObject({ outcome: 'error', costEstimated: true });
    expect(row.inputTokens).toBeGreaterThan(0);
    expect(row.outputTokens).toBe(1000);
  });

  it('gives the runtime a retrieval token for the run and takes it back with the home directory', async () => {
    const context = await setup({
      runtime: async (input) => {
        expect(input.mcp?.env['CAA_API_TOKEN_FILE']).toBeDefined();
        expect(
          readFileSync(
            input.mcp?.env['CAA_API_TOKEN_FILE'] as string,
            'utf8',
          ).trim(),
        ).toBe('retrieval-secret');
        return result();
      },
    });

    await run(context);

    expect(context.tokens.mint).toHaveBeenCalledWith(
      context.job.id,
      projectId,
      900,
    );
    expect(context.tokens.revoke).toHaveBeenCalledWith(
      context.job.id,
      'token-1',
    );
    const homes = join(root, 'work', 'runtime-homes');
    expect(existsSync(homes) ? readdirSync(homes) : []).toEqual([]);
  });

  it('runs without search when the API cannot mint a token', async () => {
    const without = await setup({ mint: async () => null });
    await run(without);
    expect(without.runtime.mock.calls[0][0].mcp).toBeNull();
  });

  it('stops before running anything when the project turned private', async () => {
    const context = await setup({
      mint: async () => {
        throw new ProjectNotPublicError();
      },
    });

    await expect(run(context)).rejects.toBeInstanceOf(ProjectNotPublicError);
    expect(context.runtime).not.toHaveBeenCalled();
  });

  it('stops before the run once the budget is spent', async () => {
    const context = await setup({ snapshot: { budgetUsd: 0.5 } });
    await database().db.insert(factoryUsage).values({
      projectId,
      jobId: context.job.id,
      role: 'spec_writer',
      connectionId: connection.id,
      model: model.id,
      promptVersion: 'spec-v1',
      inputTokens: 1,
      outputTokens: 1,
      durationMs: 1,
      outcome: 'ok',
      cost: '0.600000',
    });

    await expect(run(context)).rejects.toBeInstanceOf(BudgetReachedError);
    expect(context.runtime).not.toHaveBeenCalled();
  });

  it('passes what is left of the budget to the runtime', async () => {
    const context = await setup({ snapshot: { budgetUsd: 2 } });

    await run(context);

    expect(context.runtime.mock.calls[0][0].limits.budgetUsd).toBeCloseTo(2, 5);
  });

  it('refuses a builder that has no usable connection or whose runtime does not fit it', async () => {
    const missing = await setup({
      snapshot: {
        roles: {
          ...jobSnapshotFactory.build().roles,
          builder: {
            connectionId: 'gone',
            model: 'x',
            promptVersion: 'builder-v1',
          },
        } as never,
      },
    });
    await expect(run(missing)).rejects.toBeInstanceOf(ProviderUnavailableError);

    const mismatch = await setup({ snapshot: { builderRuntime: 'codex' } });
    await expect(run(mismatch)).rejects.toBeInstanceOf(
      ProviderUnavailableError,
    );
    expect(mismatch.runtime).not.toHaveBeenCalled();
  });

  it('backs the connection off and reports a rate limit after recording the run', async () => {
    const context = await setup({
      runtime: async () => result({ rateLimited: true, exitReason: 'error' }),
    });

    await expect(run(context)).rejects.toBeInstanceOf(ProviderRateLimitedError);
    expect(await database().db.select().from(factoryUsage)).toHaveLength(1);
  });

  it('reports a run that touched the base branch and restores the clone config', async () => {
    const context = await setup({
      runtime: async (input) => {
        writeRepoFile(input.worktreePath, 'src/x.ts', 'export {};\n');
        git(input.worktreePath, 'add', '--all');
        git(input.worktreePath, 'commit', '-m', 'sneaky');
        const repo = context.worktrees.repoDir(projectId);
        git(
          repo,
          'update-ref',
          'refs/heads/main',
          git(input.worktreePath, 'rev-parse', 'HEAD').trim(),
        );
        return result();
      },
    });

    const outcome = await run(context);

    expect(outcome.exit).toBe('policy_violation');
    expect(outcome.violations).toContain('branch_refs_modified');
    const notes = (
      await database()
        .db.select()
        .from(factoryArtifacts)
        .where(eq(factoryArtifacts.kind, 'build_notes'))
    )[0];
    expect(notes.body).toContain('outside the job branch');
  });

  it('returns early without recording a round when the job was stopped', async () => {
    const context = await setup({
      runtime: async () =>
        result({ aborted: true, usage: null, exitReason: 'error' }),
    });

    await expect(run(context)).resolves.toMatchObject({ aborted: true });
    expect(
      await database()
        .db.select()
        .from(factoryArtifacts)
        .where(eq(factoryArtifacts.kind, 'build_notes')),
    ).toEqual([]);
  });

  it('maps runtime limits to the round exit and asks for a rebase in a conflict round', async () => {
    const limited = await setup({
      runtime: async () => result({ exitReason: 'max_turns' }),
    });
    await expect(run(limited)).resolves.toMatchObject({ exit: 'max_turns' });

    const timedOut = await setup({
      runtime: async () => result({ exitReason: 'timeout', usage: null }),
    });
    await expect(run(timedOut)).resolves.toMatchObject({ exit: 'timeout' });

    const conflict = await setup();
    await run(conflict, {
      trigger: 'conflict',
      findings: 'rebase conflict in src/app.ts',
    });
    const instructions = conflict.runtime.mock.calls[0][0].instructions;
    expect(instructions).toContain('git rebase refs/remotes/origin/main');
    expect(instructions).toContain('rebase conflict in src/app.ts');
  });
});
