import { mkdtempSync, rmSync } from 'node:fs';
import { createServer, connect, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { uniqueSocketPath } from '@codebase-ai/server-testing';
import { socketRequest } from './testing/socket-request';
import { start, type RunningRunner } from './start';

const freePort = () =>
  new Promise<number>((resolve) => {
    const probe = createServer();
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address() as { port: number };
      probe.close(() => resolve(port));
    });
  });

describe('start', () => {
  let root: string;
  let runner: RunningRunner;
  let upstream: Server | undefined;

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'runner-start-'));
  });

  afterEach(async () => {
    await runner.close();
    await new Promise((resolve) =>
      upstream ? upstream.close(resolve) : resolve(null),
    );
    upstream = undefined;
    rmSync(root, { recursive: true, force: true });
  });

  it('serves on the socket', async () => {
    const socketPath = uniqueSocketPath('runner-start');
    runner = await start({ RUNNER_SOCKET: socketPath, RUNNER_WORK_ROOT: root });

    await expect(
      socketRequest(socketPath, 'GET', '/health').response,
    ).resolves.toMatchObject({ status: 200 });
  });

  it('relays loopback connections to the API socket only when one is configured', async () => {
    const apiSocket = uniqueSocketPath('runner-api');
    upstream = createServer((socket) =>
      socket.on('data', (data) => socket.end(`echo:${data.toString()}`)),
    );
    await new Promise<void>((resolve) => upstream?.listen(apiSocket, resolve));
    const port = await freePort();
    runner = await start({
      RUNNER_SOCKET: uniqueSocketPath('runner-start'),
      RUNNER_WORK_ROOT: root,
      RUNNER_API_SOCKET: apiSocket,
      RUNNER_RELAY_PORT: String(port),
    });

    const reply = await new Promise<string>((resolve, reject) => {
      const client = connect(port, '127.0.0.1', () => client.write('ping'));
      const chunks: Buffer[] = [];
      client.on('data', (chunk) => chunks.push(chunk));
      client.on('end', () => resolve(Buffer.concat(chunks).toString()));
      client.on('error', reject);
    });

    expect(reply).toBe('echo:ping');
  });

  it('drops a relayed connection when the API socket is unreachable', async () => {
    const port = await freePort();
    runner = await start({
      RUNNER_SOCKET: uniqueSocketPath('runner-start'),
      RUNNER_WORK_ROOT: root,
      RUNNER_API_SOCKET: uniqueSocketPath('runner-missing'),
      RUNNER_RELAY_PORT: String(port),
    });

    await new Promise<void>((resolve) => {
      const client = connect(port, '127.0.0.1');
      client.on('error', () => resolve());
      client.on('close', () => resolve());
    });
  });
});
