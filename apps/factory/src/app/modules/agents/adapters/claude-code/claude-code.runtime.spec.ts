import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { faker } from '@codebase-ai/shared-testing';
import { modelConnectionFactory } from '../../../../../testing/factories/model-connection.factory';
import { execResult, FakeRunner } from '../../../../../testing/fake-runner';
import { makeTempDir, removeDir } from '../../../../../testing/git-fixtures';
import type { RuntimeRunInput } from '../../types/agent-runtime';
import { ClaudeCodeRuntime } from './claude-code.runtime';

const resultJson = JSON.stringify({
  type: 'result',
  subtype: 'success',
  is_error: false,
  result: 'done',
  usage: { input_tokens: 10, output_tokens: 5 },
});

describe('ClaudeCodeRuntime', () => {
  let home: string;
  const key = faker.string.alphanumeric(40);

  const input = (
    overrides: Partial<RuntimeRunInput> = {},
  ): RuntimeRunInput => ({
    worktreePath: '/work/p/worktrees/job-1',
    homeDir: home,
    instructions: 'Build the thing',
    connection: modelConnectionFactory.build({
      protocol: 'anthropic-messages',
      baseUrl: 'http://host.docker.internal:6655/anthropic',
      auth: { type: 'bearer', keyEnv: 'KEY' },
      key,
    }),
    model: 'claude-x',
    limits: {
      timeoutMs: 60_000,
      maxTurns: 25,
      outputLimitBytes: 4096,
      budgetUsd: null,
    },
    mcp: null,
    ...overrides,
  });

  beforeEach(() => {
    home = makeTempDir('claude-home-');
  });
  afterEach(() => removeDir(home));

  it('runs Claude Code in print mode with the prompt on stdin and only the role connection in the environment', async () => {
    const runner = new FakeRunner(() => execResult({ output: resultJson }));

    const result = await new ClaudeCodeRuntime(runner).run(input());

    const [request] = runner.requests;
    expect(request.cwd).toBe('/work/p/worktrees/job-1');
    expect(request.stdin).toBe('Build the thing');
    expect(request.invocation).toMatchObject({
      kind: expect.stringMatching(/exec|shell/),
    });
    const text = JSON.stringify(request.invocation);
    expect(text).toContain('--output-format');
    expect(text).toContain('--max-turns');
    expect(text).toContain('25');
    expect(text).toContain('--no-session-persistence');
    expect(request.env).toMatchObject({
      HOME: home,
      CLAUDE_CONFIG_DIR: join(home, '.claude'),
      ANTHROPIC_BASE_URL: 'http://host.docker.internal:6655/anthropic',
      ANTHROPIC_MODEL: 'claude-x',
      ANTHROPIC_AUTH_TOKEN: key,
    });
    expect(
      Object.keys(request.env).filter((name) =>
        /GITHUB|FACTORY|DATABASE/i.test(name),
      ),
    ).toEqual([]);
    expect(result).toMatchObject({
      summary: 'done',
      exitReason: 'completed',
      usage: { input: 10, output: 5, cacheRead: 0, cacheWrite: 0 },
    });
  });

  it('uses the x-api-key variable for such connections', async () => {
    const runner = new FakeRunner(() => execResult({ output: resultJson }));
    const connection = modelConnectionFactory.build({
      protocol: 'anthropic-messages',
      auth: { type: 'x-api-key', keyEnv: 'KEY' },
      key,
    });

    await new ClaudeCodeRuntime(runner).run(input({ connection }));

    expect(runner.requests[0].env).toMatchObject({ ANTHROPIC_API_KEY: key });
    expect(runner.requests[0].env).not.toHaveProperty('ANTHROPIC_AUTH_TOKEN');
  });

  it('passes the MCP server and the remaining budget, and writes the config only to the run home', async () => {
    const runner = new FakeRunner(() => execResult({ output: resultJson }));
    const mcp = {
      command: 'node',
      args: ['/opt/mcp/main.js'],
      env: {
        CAA_API_URL: 'http://127.0.0.1:3000',
        CAA_API_TOKEN_FILE: join(home, 'retrieval-token'),
      },
    };

    await new ClaudeCodeRuntime(runner).run(
      input({
        mcp,
        limits: {
          timeoutMs: 1000,
          maxTurns: 5,
          outputLimitBytes: 1024,
          budgetUsd: 1.234,
        },
      }),
    );

    const text = JSON.stringify(runner.requests[0].invocation);
    expect(text).toContain('--strict-mcp-config');
    expect(text).toContain('mcp__codebase-ai__search');
    expect(text).toContain('--max-budget-usd');
    expect(text).toContain('1.23');
    const written = JSON.parse(readFileSync(join(home, 'mcp.json'), 'utf8'));
    expect(written).toEqual({ mcpServers: { 'codebase-ai': mcp } });
  });

  it('adds no MCP flags without a server', async () => {
    const runner = new FakeRunner(() => execResult({ output: resultJson }));

    await new ClaudeCodeRuntime(runner).run(input());

    expect(JSON.stringify(runner.requests[0].invocation)).not.toContain(
      'mcp-config',
    );
    expect(existsSync(join(home, 'mcp.json'))).toBe(false);
  });

  it('maps a timeout, an abort, and a missing runtime without a usage report', async () => {
    const reasons = [
      [{ timedOut: true }, 'timeout', false],
      [{ aborted: true }, 'error', true],
      [{ spawnFailed: true }, 'error', false],
    ] as const;

    for (const [overrides, exitReason, aborted] of reasons) {
      const runner = new FakeRunner(() => execResult(overrides));
      await expect(
        new ClaudeCodeRuntime(runner).run(input()),
      ).resolves.toMatchObject({
        exitReason,
        aborted,
        usage: null,
      });
    }
  });
});
