import { createServer, type IncomingMessage, type Server } from 'node:http';
import { uniqueSocketPath } from '@codebase-ai/server-testing';
import { loadFactoryConfig } from '../../../../config/factory-config';
import type { RunnerExecRequest } from '../../types/command-runner';
import { RunnerUnavailableError } from '../../errors/runner-unavailable.error';
import { ContainerRunnerAdapter } from './container-runner.adapter';

const readBody = async (request: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return JSON.parse(Buffer.concat(chunks).toString('utf8')) as Record<
    string,
    unknown
  >;
};

const result = {
  exitCode: 0,
  timedOut: false,
  aborted: false,
  spawnFailed: false,
  truncated: false,
  output: 'done',
  durationMs: 12,
};

describe('ContainerRunnerAdapter', () => {
  let socketPath: string;
  let server: Server | undefined;
  let received: Record<string, unknown> | undefined;
  let closed: boolean;

  const adapter = () =>
    new ContainerRunnerAdapter(
      loadFactoryConfig({ FACTORY_RUNNER_SOCKET: socketPath }),
    );
  const request = (overrides: Partial<RunnerExecRequest> = {}) => ({
    cwd: '/work/job-1',
    invocation: { kind: 'shell' as const, command: 'npm test' },
    env: { FACTORY_JOB_SLOT: '0' },
    timeoutMs: 5000,
    outputLimitBytes: 4096,
    ...overrides,
  });
  const listen = (
    handler: (
      body: Record<string, unknown>,
    ) => { status: number; body: unknown } | null,
  ) =>
    new Promise<void>((resolve) => {
      server = createServer((incoming, outgoing) => {
        outgoing.on('close', () => (closed = true));
        readBody(incoming).then((body) => {
          received = body;
          const reply = handler(body);
          if (!reply) return;
          outgoing.writeHead(reply.status, {
            'content-type': 'application/json',
          });
          outgoing.end(JSON.stringify(reply.body));
        });
      });
      server.listen(socketPath, resolve);
    });

  beforeEach(() => {
    socketPath = uniqueSocketPath('factory-runner');
    received = undefined;
    closed = false;
  });
  afterEach(async () => {
    server?.closeAllConnections();
    await new Promise((resolve) =>
      server ? server.close(resolve) : resolve(null),
    );
    server = undefined;
  });

  it('posts the request without the abort signal and returns the runner result', async () => {
    await listen(() => ({ status: 200, body: result }));

    await expect(adapter().exec(request({ stdin: 'prompt' }))).resolves.toEqual(
      result,
    );

    expect(received).toEqual({
      cwd: '/work/job-1',
      invocation: { kind: 'shell', command: 'npm test' },
      env: { FACTORY_JOB_SLOT: '0' },
      stdin: 'prompt',
      timeoutMs: 5000,
      outputLimitBytes: 4096,
    });
  });

  it('reports an unreachable runner', async () => {
    await expect(adapter().exec(request())).rejects.toBeInstanceOf(
      RunnerUnavailableError,
    );
  });

  it('treats a refusal or a malformed answer as an unavailable runner', async () => {
    await listen(() => ({
      status: 403,
      body: { error: 'cwd_outside_work_root' },
    }));
    await expect(adapter().exec(request())).rejects.toBeInstanceOf(
      RunnerUnavailableError,
    );

    server?.closeAllConnections();
    await new Promise((resolve) => server?.close(resolve));
    await listen(() => ({ status: 200, body: { unexpected: true } }));
    await expect(adapter().exec(request())).rejects.toBeInstanceOf(
      RunnerUnavailableError,
    );
  });

  it('drops the connection when aborted so the runner stops the command', async () => {
    await listen(() => null);
    const controller = new AbortController();
    const running = adapter().exec(request({ signal: controller.signal }));
    setTimeout(() => controller.abort(), 200);

    await expect(running).resolves.toMatchObject({
      aborted: true,
      exitCode: null,
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(closed).toBe(true);
  });

  it('does not contact the runner when already aborted', async () => {
    await listen(() => ({ status: 200, body: result }));
    const controller = new AbortController();
    controller.abort();

    await expect(
      adapter().exec(request({ signal: controller.signal })),
    ).resolves.toMatchObject({ aborted: true });
  });
});
