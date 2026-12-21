import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { faker } from '@codebase-ai/shared-testing';
import { modelConnectionFactory } from '../../../../../testing/factories/model-connection.factory';
import { execResult, FakeRunner } from '../../../../../testing/fake-runner';
import { makeTempDir, removeDir } from '../../../../../testing/git-fixtures';
import type { RuntimeRunInput } from '../../types/agent-runtime';
import { CodexRuntime } from './codex.runtime';

const events = [
  { type: 'item.completed', item: { type: 'agent_message', text: 'finished' } },
  {
    type: 'turn.completed',
    usage: { input_tokens: 100, cached_input_tokens: 20, output_tokens: 7 },
  },
]
  .map((event) => JSON.stringify(event))
  .join('\n');

describe('CodexRuntime', () => {
  let home: string;
  const key = faker.string.alphanumeric(40);

  const input = (): RuntimeRunInput => ({
    worktreePath: '/work/p/worktrees/job-1',
    homeDir: home,
    instructions: 'Build the thing',
    connection: modelConnectionFactory.build({
      protocol: 'openai-chat',
      auth: { type: 'bearer', keyEnv: 'KEY' },
      key,
    }),
    model: 'gpt-x',
    limits: {
      timeoutMs: 60_000,
      maxTurns: 25,
      outputLimitBytes: 4096,
      budgetUsd: null,
    },
    mcp: null,
  });

  beforeEach(() => {
    home = makeTempDir('codex-home-');
  });
  afterEach(() => removeDir(home));

  it('writes a provider config into its own home and passes the key only as its own variable', async () => {
    const runner = new FakeRunner(() => execResult({ output: events }));

    const result = await new CodexRuntime(runner).run(input());

    const [request] = runner.requests;
    expect(request.stdin).toBe('Build the thing');
    expect(JSON.stringify(request.invocation)).toContain('exec');
    expect(JSON.stringify(request.invocation)).toContain('--json');
    expect(request.env).toEqual({
      HOME: home,
      CODEX_HOME: join(home, '.codex'),
      FACTORY_RUNTIME_KEY: key,
    });
    const config = readFileSync(join(home, '.codex', 'config.toml'), 'utf8');
    expect(config).toContain('wire_api = "chat"');
    expect(config).not.toContain(key);
    expect(result).toMatchObject({
      summary: 'finished',
      exitReason: 'completed',
      usage: { input: 80, cacheRead: 20, output: 7 },
    });
  });

  it('passes no key variable for a connection without authentication', async () => {
    const runner = new FakeRunner(() => execResult({ output: events }));
    const run = input();
    run.connection = modelConnectionFactory.build({ auth: { type: 'none' } });

    await new CodexRuntime(runner).run(run);

    expect(runner.requests[0].env).not.toHaveProperty('FACTORY_RUNTIME_KEY');
  });

  it('maps a timeout, an abort, and a missing runtime without a usage report', async () => {
    for (const [overrides, exitReason, aborted] of [
      [{ timedOut: true }, 'timeout', false],
      [{ aborted: true }, 'error', true],
      [{ spawnFailed: true }, 'error', false],
    ] as const) {
      const runner = new FakeRunner(() => execResult(overrides));
      rmSync(join(home, '.codex'), { recursive: true, force: true });
      await expect(
        new CodexRuntime(runner).run(input()),
      ).resolves.toMatchObject({
        exitReason,
        aborted,
        usage: null,
      });
    }
  });
});
