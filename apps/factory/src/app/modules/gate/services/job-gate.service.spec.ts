import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { Logger } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import { faker } from '@codebase-ai/shared-testing';
import { loadFactoryConfig } from '../../../config/factory-config';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import { factoryJobEvents } from '../../../database/schema/factory-job-events/table';
import { factoryJobs } from '../../../database/schema/factory-jobs/table';
import { factoryRounds } from '../../../database/schema/factory-rounds/table';
import type { JobSettingsSnapshot } from '../../../database/schema/factory-jobs/columns';
import { jobInsertFactory } from '../../../../testing/factories/job.factory';
import { describeWithFactoryDatabase } from '../../../../testing/factory-test-database';
import {
  makeTempDir,
  removeDir,
  TestRemote,
  writeRepoFile,
} from '../../../../testing/git-fixtures';
import { JobLifecycleService } from '../../jobs/services/job-lifecycle.service';
import { JobsQueryService } from '../../jobs/services/jobs-query.service';
import { RunningWorkRegistry } from '../../jobs/services/running-work-registry.service';
import { FactoryProjectNotPublicError } from '../../projects/errors/factory-project-not-public.error';
import type { FactoryProjectsService } from '../../projects/services/factory-projects.service';
import { HostRunnerAdapter } from '../../runner/adapters/host/host-runner.adapter';
import { GitService } from '../../workspace/services/git.service';
import { ProjectLockService } from '../../workspace/services/project-lock.service';
import { WorktreeService } from '../../workspace/services/worktree.service';
import { GateSlotService } from './gate-slot.service';
import { GateService } from './gate.service';
import { JobGateService } from './job-gate.service';

const node = (script: string) => `node -e "${script}"`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describeWithFactoryDatabase('JobGateService', 'jobgate', (database) => {
  let root: string;
  let remote: TestRemote;
  const projectId = faker.string.uuid();
  const secret = faker.string.alphanumeric(40);
  let publicProject = true;

  beforeEach(() => {
    root = makeTempDir();
    remote = new TestRemote(root);
    publicProject = true;
  });

  afterEach(() => removeDir(root));

  const build = (gates = 1) => {
    const config = loadFactoryConfig({
      EXTERNAL_DISCLOSURE_ENABLED: 'true',
      FACTORY_WORK_DIR: join(root, 'work'),
      FACTORY_MAX_CONCURRENT_GATES: String(gates),
    });
    const projects = {
      requirePublic: jest.fn(async () => {
        if (!publicProject) throw new FactoryProjectNotPublicError();
      }),
      linkedProject: jest.fn(async () => ({
        link: { baseBranch: 'main' },
        host: config.githubHosts[0],
      })),
    } as unknown as FactoryProjectsService;
    const worktrees = new WorktreeService(
      config,
      new GitService(config),
      new ProjectLockService(),
    );
    const running = new RunningWorkRegistry();
    const lifecycle = new JobLifecycleService(database().service);
    const queries = new JobsQueryService(database().service);
    const gate = new JobGateService(
      config,
      database().service,
      projects,
      queries,
      lifecycle,
      running,
      new GateSlotService(config),
      new GateService(config, new HostRunnerAdapter()),
      worktrees,
    );
    return { gate, worktrees, running, lifecycle, projects };
  };

  const snapshot = (overrides: Partial<JobSettingsSnapshot> = {}) => ({
    concurrency: 1,
    checksCommand: node("console.log('checks ok')"),
    checkTimeoutSeconds: 60,
    checkEnvironment: {},
    protectedPaths: [],
    worktreeRetentionHours: 24,
    ...overrides,
  });

  const seedJob = async (
    worktrees: WorktreeService,
    overrides: Partial<JobSettingsSnapshot> = {},
  ) => {
    const input = jobInsertFactory.build({ projectId });
    const [job] = await database()
      .db.insert(factoryJobs)
      .values({
        ...input,
        status: 'build',
        waitReason: null,
        settingsSnapshot: snapshot(overrides),
      })
      .returning();
    const { path, branch } = await worktrees.prepareJobWorktree({
      projectId,
      remoteUrl: remote.path,
      token: secret,
      baseBranch: 'main',
      jobId: job.id,
      branch: `factory/${job.issueNumber}-work`,
    });
    const [updated] = await database()
      .db.update(factoryJobs)
      .set({ worktreePath: path, branch })
      .where(eq(factoryJobs.id, job.id))
      .returning();
    return updated;
  };

  const stateOf = async (jobId: string) =>
    (
      await database()
        .db.select()
        .from(factoryJobs)
        .where(eq(factoryJobs.id, jobId))
    )[0];
  const roundsOf = (jobId: string) =>
    database()
      .db.select()
      .from(factoryRounds)
      .where(eq(factoryRounds.jobId, jobId));
  const artifactsOf = (jobId: string) =>
    database()
      .db.select()
      .from(factoryArtifacts)
      .where(eq(factoryArtifacts.jobId, jobId));
  const reasonsOf = async (jobId: string) =>
    (
      await database()
        .db.select()
        .from(factoryJobEvents)
        .where(eq(factoryJobEvents.jobId, jobId))
    )
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime())
      .map((event) => event.reasonCode);

  const untilRunning = async (jobId: string) => {
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const job = await stateOf(jobId);
      if (job.status === 'gate' && job.waitReason === null) return;
      await sleep(30);
    }
    throw new Error('gate did not start');
  };

  it('runs the gate in the worktree, records a round and a checks artifact, and returns the job to build', async () => {
    const { gate, worktrees } = build();
    const job = await seedJob(worktrees);

    await gate.request(job.id);
    await gate.whenIdle();

    expect(await stateOf(job.id)).toMatchObject({
      status: 'build',
      waitReason: null,
    });
    expect((await stateOf(job.id)).diskUsageBytes).toBeGreaterThan(0);
    const [round] = await roundsOf(job.id);
    expect(round).toMatchObject({ roundNumber: 1, gateResult: 'pass' });
    expect(round.finishedAt).toBeInstanceOf(Date);
    const [artifact] = await artifactsOf(job.id);
    expect(artifact).toMatchObject({
      kind: 'checks',
      verdict: 'pass',
      roundId: round.id,
    });
    expect(artifact.body).toContain('## Checks: Passed');
    expect(artifact.body).toContain('checks ok');
    expect(await reasonsOf(job.id)).toEqual([
      'gate_requested',
      'gate_started',
      'gate_pass',
    ]);
  });

  it('returns the job to build and logs only its id when the gate cannot start', async () => {
    const { gate, worktrees, projects } = build();
    const job = await seedJob(worktrees);
    jest
      .mocked(projects.linkedProject)
      .mockRejectedValueOnce(new Error(secret));
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();

    await gate.request(job.id);
    await gate.whenIdle();

    expect(await stateOf(job.id)).toMatchObject({
      status: 'build',
      waitReason: null,
    });
    expect(await reasonsOf(job.id)).toEqual([
      'gate_requested',
      'gate_started',
      'gate_error',
    ]);
    const logged = warn.mock.calls.flat().join('\n');
    expect(logged).toContain(job.id);
    expect(logged).not.toContain(secret);
    warn.mockRestore();
  });

  it('numbers rounds and records a failing run', async () => {
    const { gate, worktrees } = build();
    const job = await seedJob(worktrees, {
      checksCommand: node("console.log('lint failed'); process.exit(2)"),
    });

    await gate.request(job.id);
    await gate.whenIdle();
    await gate.request(job.id);
    await gate.whenIdle();

    expect(
      (await roundsOf(job.id)).map((round) => round.roundNumber).sort(),
    ).toEqual([1, 2]);
    const artifacts = await artifactsOf(job.id);
    expect(artifacts.map((artifact) => artifact.verdict)).toEqual([
      'fail',
      'fail',
    ]);
    expect(artifacts[0].body).toContain('lint failed');
    expect((await stateOf(job.id)).status).toBe('build');
  });

  it('fails the gate without running the checks when the diff touches a protected path', async () => {
    const { gate, worktrees } = build();
    const job = await seedJob(worktrees, {
      protectedPaths: ['.github/**', 'package-lock.json'],
      checksCommand: node("require('fs').writeFileSync('ran.txt', 'x')"),
    });
    writeRepoFile(job.worktreePath as string, '.github/workflows/ci.yml', 'x');
    writeRepoFile(job.worktreePath as string, 'src/ok.ts', 'x');

    await gate.request(job.id);
    await gate.whenIdle();

    const [round] = await roundsOf(job.id);
    expect(round.gateResult).toBe('fail');
    const [artifact] = await artifactsOf(job.id);
    expect(artifact.body).toContain('Protected paths touched');
    expect(artifact.body).toContain('.github/workflows/ci.yml');
    expect(artifact.body).not.toContain('src/ok.ts');
    expect(existsSync(join(job.worktreePath as string, 'ran.txt'))).toBe(false);
  });

  it('holds a second gate with waiting_for_gate_slot until the first finishes', async () => {
    const { gate, worktrees } = build(1);
    const slow = node('setTimeout(() => undefined, 1200)');
    const first = await seedJob(worktrees, { checksCommand: slow });
    const second = await seedJob(worktrees, { checksCommand: slow });

    await gate.request(first.id);
    await untilRunning(first.id);
    await gate.request(second.id);

    expect(await stateOf(second.id)).toMatchObject({
      status: 'gate',
      waitReason: 'waiting_for_gate_slot',
    });
    await gate.whenIdle();
    await gate.dispatchPending();
    await untilRunning(second.id);
    await gate.whenIdle();

    expect((await stateOf(first.id)).status).toBe('build');
    expect((await stateOf(second.id)).status).toBe('build');
    expect(await reasonsOf(second.id)).toEqual([
      'gate_requested',
      'gate_started',
      'gate_pass',
    ]);
  });

  it('runs two gates at once on different slots when the gate limit is 2', async () => {
    const { gate, worktrees } = build(2);
    const command = node(
      "console.log('slot=' + process.env.FACTORY_JOB_SLOT); setTimeout(() => undefined, 400)",
    );
    const first = await seedJob(worktrees, { checksCommand: command });
    const second = await seedJob(worktrees, { checksCommand: command });

    await Promise.all([gate.request(first.id), gate.request(second.id)]);
    await gate.whenIdle();

    const bodies = [
      ...(await artifactsOf(first.id)),
      ...(await artifactsOf(second.id)),
    ].map((artifact) => /slot=(\d)/.exec(artifact.body)?.[1]);
    expect(new Set(bodies).size).toBe(2);
  });

  it('keeps secrets and check output out of the artifact and the logs', async () => {
    process.env['GITHUB_COM_TOKEN'] = secret;
    process.env['FACTORY_DATABASE_URL'] =
      `postgres://factory:${secret}@db/factory`;
    const logged: string[] = [];
    jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(
        (message: unknown) => void logged.push(String(message)),
      );
    try {
      const { gate, worktrees } = build();
      const job = await seedJob(worktrees, {
        checksCommand: node(
          "console.log('SENTINEL-OUTPUT'); console.log(JSON.stringify(process.env))",
        ),
      });

      await gate.request(job.id);
      await gate.whenIdle();

      const [artifact] = await artifactsOf(job.id);
      expect(artifact.body).toContain('SENTINEL-OUTPUT');
      expect(artifact.body).not.toContain(secret);
      expect(logged.length).toBeGreaterThan(0);
      expect(logged.join('\n')).not.toContain('SENTINEL-OUTPUT');
      expect(logged.join('\n')).toMatch(/exit=0 duration=\d+ms/);
    } finally {
      delete process.env['GITHUB_COM_TOKEN'];
      delete process.env['FACTORY_DATABASE_URL'];
      jest.restoreAllMocks();
    }
  });

  it('stops a running gate when the job is paused and keeps the pause', async () => {
    const { gate, worktrees, running, lifecycle } = build();
    const job = await seedJob(worktrees, {
      checksCommand: node('setTimeout(() => undefined, 30000)'),
    });

    await gate.request(job.id);
    await untilRunning(job.id);
    await lifecycle.transition(job.id, {
      to: 'paused',
      waitReason: 'paused_by_human',
      actor: 'human',
      reasonCode: 'paused_by_human',
    });
    running.abort(job.id);
    await gate.whenIdle();

    expect(await stateOf(job.id)).toMatchObject({
      status: 'paused',
      waitReason: 'paused_by_human',
    });
    const [round] = await roundsOf(job.id);
    expect(round.gateResult).toBe('error');
    expect((await artifactsOf(job.id))[0].body).toContain('paused or rejected');
  });

  it('refuses a gate request for a job that is not in build, has no command, or whose project turned private', async () => {
    const { gate, worktrees, lifecycle } = build();
    const job = await seedJob(worktrees);
    const noCommand = await seedJob(worktrees, { checksCommand: '' });

    await expect(gate.request(noCommand.id)).rejects.toMatchObject({
      status: 422,
    });
    publicProject = false;
    await expect(gate.request(job.id)).rejects.toBeInstanceOf(
      FactoryProjectNotPublicError,
    );
    publicProject = true;
    await lifecycle.transition(job.id, {
      to: 'rejected',
      actor: 'human',
      reasonCode: 'rejected_by_human',
    });
    await expect(gate.request(job.id)).rejects.toMatchObject({ status: 409 });

    expect(await roundsOf(job.id)).toEqual([]);
  });

  it('closes a gate that was running when the factory restarted and returns the job to build', async () => {
    const { gate, worktrees } = build();
    const job = await seedJob(worktrees);
    await database()
      .db.update(factoryJobs)
      .set({ status: 'gate' })
      .where(eq(factoryJobs.id, job.id));
    await database()
      .db.insert(factoryRounds)
      .values({ jobId: job.id, roundNumber: 1 });

    await gate.recoverInterrupted();

    expect((await stateOf(job.id)).status).toBe('build');
    const [round] = await roundsOf(job.id);
    expect(round).toMatchObject({ gateResult: 'error' });
    expect(round.finishedAt).toBeInstanceOf(Date);
    expect((await artifactsOf(job.id))[0]).toMatchObject({ verdict: 'error' });
    expect(await reasonsOf(job.id)).toEqual(['gate_interrupted']);
  });

  it('leaves gates that are only waiting for a slot alone on restart', async () => {
    const { gate, worktrees } = build();
    const job = await seedJob(worktrees);
    await database()
      .db.update(factoryJobs)
      .set({ status: 'gate', waitReason: 'waiting_for_gate_slot' })
      .where(and(eq(factoryJobs.id, job.id)));

    await gate.recoverInterrupted();

    expect(await stateOf(job.id)).toMatchObject({
      status: 'gate',
      waitReason: 'waiting_for_gate_slot',
    });
  });
});
