import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import type { Server } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { uniqueSocketPath } from '@codebase-ai/server-testing';
import { loadRunnerConfig, type RunnerConfig } from '../config/runner-config';
import { socketRequest } from '../testing/socket-request';
import { createRunnerServer } from './create-runner-server';

const node = (script: string) => `node -e "${script}"`;
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('createRunnerServer', () => {
  let root: string;
  let workDirectory: string;
  let socketPath: string;
  let server: Server;

  const listen = async (overrides: Partial<RunnerConfig> = {}) => {
    server = createRunnerServer({
      ...loadRunnerConfig({ RUNNER_WORK_ROOT: root }),
      ...overrides,
    });
    await new Promise<void>((resolve) => server.listen(socketPath, resolve));
  };

  const exec = (overrides: Record<string, unknown> = {}) =>
    socketRequest(socketPath, 'POST', '/exec', {
      cwd: workDirectory,
      invocation: { kind: 'shell', command: node("console.log('ran')") },
      env: {},
      timeoutMs: 30000,
      outputLimitBytes: 65536,
      ...overrides,
    });

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'runner-root-'));
    workDirectory = join(root, 'job-1');
    mkdirSync(workDirectory);
    socketPath = uniqueSocketPath('runner');
  });

  afterEach(async () => {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
    rmSync(root, { recursive: true, force: true });
  });

  it('answers the health probe and refuses everything else', async () => {
    await listen();

    await expect(
      socketRequest(socketPath, 'GET', '/health').response,
    ).resolves.toMatchObject({ status: 200, body: { status: 'ok' } });
    await expect(
      socketRequest(socketPath, 'GET', '/exec').response,
    ).resolves.toMatchObject({ status: 404 });
    await expect(
      socketRequest(socketPath, 'POST', '/other', {}).response,
    ).resolves.toMatchObject({ status: 404 });
  });

  it('runs a command inside the work root and returns its result', async () => {
    await listen();

    const { status, body } = await exec().response;

    expect(status).toBe(200);
    expect(body).toMatchObject({ exitCode: 0, timedOut: false });
    expect(body['output']).toContain('ran');
  });

  it('adds the request environment on top of an allowlisted base', async () => {
    process.env['GITHUB_COM_TOKEN'] = 'secret-token';
    try {
      await listen();

      const { body } = await exec({
        invocation: {
          kind: 'shell',
          command: node('console.log(JSON.stringify(process.env))'),
        },
        env: { ADDED: 'yes' },
      }).response;

      const seen = JSON.parse(body['output'] as string) as Record<
        string,
        string
      >;
      expect(seen['ADDED']).toBe('yes');
      expect(seen).not.toHaveProperty('GITHUB_COM_TOKEN');
    } finally {
      delete process.env['GITHUB_COM_TOKEN'];
    }
  });

  it('refuses a working directory outside the work root', async () => {
    await listen();

    await expect(
      exec({ cwd: join(root, '..') }).response,
    ).resolves.toMatchObject({
      status: 403,
      body: { error: 'cwd_outside_work_root' },
    });
    await expect(
      exec({ cwd: join(root, 'missing') }).response,
    ).resolves.toMatchObject({ status: 403 });
  });

  it('refuses malformed and oversized requests without running anything', async () => {
    await listen();

    await expect(exec({ timeoutMs: 1 }).response).resolves.toMatchObject({
      status: 400,
      body: { error: 'invalid_request' },
    });
    await expect(
      exec({ env: { 'BAD NAME': 'x' } }).response,
    ).resolves.toMatchObject({ status: 400 });
    await expect(
      exec({ stdin: 'x'.repeat(9 * 1024 * 1024) }).response,
    ).resolves.toMatchObject({ status: 413, body: { error: 'too_large' } });
  });

  it('answers 400 when the body is not JSON', async () => {
    await listen();

    await expect(
      socketRequest(socketPath, 'POST', '/exec', 'not json').response,
    ).resolves.toMatchObject({ status: 400 });
  });

  it('stops the command when the factory drops the connection and frees its place', async () => {
    await listen({ maxConcurrent: 1 });
    const long = exec({
      invocation: {
        kind: 'shell',
        command: node('setTimeout(() => undefined, 300000)'),
      },
    });
    await sleep(500);

    await expect(exec().response).resolves.toMatchObject({
      status: 503,
      body: { error: 'busy' },
    });
    long.abort();

    let status = 503;
    for (let attempt = 0; attempt < 40 && status === 503; attempt += 1) {
      await sleep(250);
      status = (await exec().response).status;
    }
    expect(status).toBe(200);
  });

  (process.getuid ? it : it.skip)(
    'reports a runner that runs as root',
    async () => {
      const getuid = jest.spyOn(process, 'getuid').mockReturnValue(0);
      try {
        await listen();

        await expect(exec().response).resolves.toMatchObject({
          status: 500,
          body: { error: 'runner_as_root' },
        });
      } finally {
        getuid.mockRestore();
      }
    },
  );
});
