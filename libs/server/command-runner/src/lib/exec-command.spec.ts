import { mkdtempSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execCommand } from './exec-command';
import type { CommandRequest } from './command-types';

const node = (script: string) => `node -e "${script}"`;

describe('execCommand', () => {
  let directory: string;
  const originalEnv = { ...process.env };

  const request = (
    overrides: Partial<CommandRequest> = {},
  ): CommandRequest => ({
    cwd: directory,
    invocation: { kind: 'shell', command: node("console.log('ok')") },
    env: {},
    timeoutMs: 30000,
    outputLimitBytes: 1024 * 1024,
    ...overrides,
  });

  beforeEach(() => {
    directory = mkdtempSync(join(tmpdir(), 'exec-command-'));
  });
  afterEach(() => {
    process.env = { ...originalEnv };
    rmSync(directory, { recursive: true, force: true });
  });

  it('captures output and the exit code of a shell command', async () => {
    const result = await execCommand(
      request({
        invocation: {
          kind: 'shell',
          command: node("console.error('bad'); process.exit(3)"),
        },
      }),
    );

    expect(result).toMatchObject({ exitCode: 3, timedOut: false });
    expect(result.output).toContain('bad');
  });

  it('runs an executable with arguments and stdin in the working directory', async () => {
    const result = await execCommand(
      request({
        invocation: {
          kind: 'exec',
          file: process.execPath,
          args: [
            '-e',
            "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>console.log(process.cwd()+'|'+s))",
          ],
        },
        stdin: 'prompt text',
      }),
    );

    const [cwd, stdin] = result.output.trim().split('|');
    expect(realpathSync(cwd)).toBe(realpathSync(directory));
    expect(stdin).toBe('prompt text');
  });

  it('passes only the allowlist and the requested variables', async () => {
    process.env['GITHUB_COM_TOKEN'] = 'secret-token';
    const result = await execCommand(
      request({
        invocation: {
          kind: 'shell',
          command: node('console.log(JSON.stringify(process.env))'),
        },
        env: { ADDED: 'yes' },
      }),
    );
    const seen = JSON.parse(result.output) as Record<string, string>;

    expect(seen['ADDED']).toBe('yes');
    expect(seen).not.toHaveProperty('GITHUB_COM_TOKEN');
  });

  it('kills the command and reports a timeout', async () => {
    const result = await execCommand(
      request({
        invocation: {
          kind: 'shell',
          command: node('setTimeout(() => undefined, 300000)'),
        },
        timeoutMs: 500,
      }),
    );

    expect(result.timedOut).toBe(true);
  });

  it('kills the command when the signal aborts, also when already aborted', async () => {
    const controller = new AbortController();
    const running = execCommand(
      request({
        invocation: {
          kind: 'shell',
          command: node('setTimeout(() => undefined, 300000)'),
        },
        signal: controller.signal,
      }),
    );
    setTimeout(() => controller.abort(), 300);
    await expect(running).resolves.toMatchObject({ aborted: true });

    await expect(
      execCommand(
        request({
          invocation: {
            kind: 'shell',
            command: node('setTimeout(() => undefined, 300000)'),
          },
          signal: controller.signal,
        }),
      ),
    ).resolves.toMatchObject({ aborted: true });
  });

  it('caps the output and marks it truncated', async () => {
    const result = await execCommand(
      request({
        invocation: {
          kind: 'shell',
          command: node("process.stdout.write('x'.repeat(20000))"),
        },
        outputLimitBytes: 1024,
      }),
    );

    expect(result.truncated).toBe(true);
    expect(Buffer.byteLength(result.output)).toBe(1024);
  });

  it('reports a missing executable as a spawn failure', async () => {
    const result = await execCommand(
      request({
        invocation: {
          kind: 'exec',
          file: join(directory, 'does-not-exist'),
          args: [],
        },
      }),
    );

    expect(result).toMatchObject({ spawnFailed: true, exitCode: null });
  });

  // `getuid` does not exist on Windows.
  (process.getuid ? it : it.skip)('refuses to run as root', () => {
    const getuid = jest.spyOn(process, 'getuid').mockReturnValue(0);
    try {
      expect(() => execCommand(request())).toThrow('never runs as root');
    } finally {
      getuid.mockRestore();
    }
  });
});
