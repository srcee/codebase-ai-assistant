import { realpathSync } from 'node:fs';
import { faker } from '@codebase-ai/shared-testing';
import { loadFactoryConfig } from '../../../config/factory-config';
import { makeTempDir, removeDir } from '../../../../testing/git-fixtures';
import { HostRunnerAdapter } from '../../runner/adapters/host/host-runner.adapter';
import { GateSlotService } from './gate-slot.service';
import { GateService, type GateRunInput } from './gate.service';

const node = (script: string) => `node -e "${script}"`;

// Real child processes start slowly on a loaded Windows machine.

describe('GateService', () => {
  let directory: string;
  const secrets = {
    GITHUB_COM_TOKEN: faker.string.alphanumeric(40),
    GITHUB_TOOLS_SAP_TOKEN: faker.string.alphanumeric(40),
    FACTORY_DATABASE_URL: `postgres://factory:${faker.string.alphanumeric(20)}@db:5432/factory`,
    DATABASE_URL: `postgres://assistant:${faker.string.alphanumeric(20)}@db:5432/assistant`,
    FACTORY_TOKEN_FILE: faker.system.filePath(),
    ANTHROPIC_API_KEY: faker.string.alphanumeric(40),
  };
  const originalEnv = { ...process.env };

  const service = (env: Record<string, string> = {}) =>
    new GateService(loadFactoryConfig(env), new HostRunnerAdapter());
  const run = (
    gate: GateService,
    command: string,
    overrides: Partial<GateRunInput> = {},
  ) =>
    gate.run({
      worktreePath: directory,
      command,
      timeoutSeconds: 30,
      declaredEnvironment: {},
      slot: 0,
      ...overrides,
    });

  beforeEach(() => {
    directory = makeTempDir();
    Object.assign(process.env, secrets);
  });

  afterEach(() => {
    process.env = { ...originalEnv };
    removeDir(directory);
  });

  it('passes on exit code 0 and captures the output', async () => {
    const outcome = await run(service(), node("console.log('all green')"));

    expect(outcome).toMatchObject({
      result: 'pass',
      reason: 'passed',
      exitCode: 0,
      timedOut: false,
      truncated: false,
    });
    expect(outcome.output).toContain('all green');
  });

  it('fails on a non-zero exit code and keeps stderr', async () => {
    const outcome = await run(
      service(),
      node("console.error('lint failed'); process.exit(3)"),
    );

    expect(outcome).toMatchObject({
      result: 'fail',
      reason: 'checks_failed',
      exitCode: 3,
    });
    expect(outcome.output).toContain('lint failed');
  });

  it('runs in the worktree', async () => {
    const outcome = await run(service(), node('console.log(process.cwd())'));

    expect(realpathSync(outcome.output.trim())).toBe(realpathSync(directory));
  });

  it('kills the checks and fails the gate on timeout', async () => {
    const outcome = await run(
      service(),
      node('setTimeout(() => undefined, 300000)'),
      { timeoutSeconds: 1 },
    );

    expect(outcome).toMatchObject({
      result: 'fail',
      reason: 'timed_out',
      timedOut: true,
    });
  });

  it('caps the output and marks it truncated', async () => {
    const outcome = await run(
      service({ FACTORY_GATE_OUTPUT_LIMIT_BYTES: '1024' }),
      node("process.stdout.write('x'.repeat(20000))"),
    );

    expect(outcome.result).toBe('pass');
    expect(outcome.truncated).toBe(true);
    expect(Buffer.byteLength(outcome.output)).toBe(1024);
  });

  it('stops when the job is paused or rejected', async () => {
    const controller = new AbortController();
    const running = run(service(), node('setTimeout(() => undefined, 60000)'), {
      signal: controller.signal,
    });
    setTimeout(() => controller.abort(), 300);

    await expect(running).resolves.toMatchObject({
      result: 'error',
      reason: 'aborted',
    });
  });

  it('reports an unconfigured command as an error without running anything', async () => {
    await expect(run(service(), '   ')).resolves.toMatchObject({
      result: 'error',
      reason: 'not_configured',
    });
  });

  it('passes none of the factory secrets to the checks, only the allowlist and declarations', async () => {
    const script = node('console.log(JSON.stringify(process.env))');
    const outcome = await run(service(), script, {
      slot: 2,
      declaredEnvironment: {
        PORT: '4300+${FACTORY_JOB_SLOT}',
        TEST_DB: 'app_${FACTORY_JOB_SLOT}',
        NX_DAEMON: 'false',
        // Reserved names are dropped even when declared.
        GITHUB_COM_TOKEN: 'declared-token',
        FACTORY_DATABASE_URL: 'declared-url',
      },
    });
    const seen = JSON.parse(outcome.output) as Record<string, string>;

    for (const name of Object.keys(secrets))
      expect(seen).not.toHaveProperty(name);
    expect(outcome.output).not.toContain(secrets.GITHUB_COM_TOKEN);
    expect(outcome.output).not.toContain('declared-token');
    expect(seen['FACTORY_JOB_SLOT']).toBe('2');
    expect(seen['PORT']).toBe('4302');
    expect(seen['TEST_DB']).toBe('app_2');
    expect(seen['NX_DAEMON']).toBe('false');
    expect(
      Object.keys(seen).filter((name) =>
        /TOKEN|SECRET|PASSWORD|API_KEY|DATABASE/i.test(name),
      ),
    ).toEqual([]);
  });

  it('gives two parallel gates different slot values', async () => {
    const config = { FACTORY_MAX_CONCURRENT_GATES: '2' };
    const slots = new GateSlotService(loadFactoryConfig(config));
    const gate = service(config);
    const first = slots.tryAcquire() as number;
    const second = slots.tryAcquire() as number;
    const script = node('console.log(process.env.FACTORY_JOB_SLOT)');

    const [a, b] = await Promise.all([
      run(gate, script, { slot: first }),
      run(gate, script, { slot: second }),
    ]);

    expect(slots.tryAcquire()).toBeNull();
    expect(a.output.trim()).toBe(String(first));
    expect(b.output.trim()).toBe(String(second));
    expect(a.output.trim()).not.toBe(b.output.trim());
  });
});

describe('GateSlotService', () => {
  it('never hands out more slots than the gate limit and reuses released ones', () => {
    const slots = new GateSlotService(
      loadFactoryConfig({ FACTORY_MAX_CONCURRENT_GATES: '2' }),
    );

    expect([
      slots.tryAcquire(),
      slots.tryAcquire(),
      slots.tryAcquire(),
    ]).toEqual([0, 1, null]);
    slots.release(0);
    expect(slots.tryAcquire()).toBe(0);
    expect(slots.inUse()).toBe(2);
  });
});
