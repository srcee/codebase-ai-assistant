import { chmod, rm } from 'node:fs/promises';
import type { Server } from 'node:net';
import { loadRunnerConfig } from './config/runner-config';
import { createApiRelay } from './relay/create-api-relay';
import { createRunnerServer } from './server/create-runner-server';
import { logLine } from './utils/log-line';

export interface RunningRunner {
  close(): Promise<void>;
}

const listen = (server: Server, ...args: [string] | [number, string]) =>
  new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(...(args as [string]), () => {
      server.off('error', reject);
      resolve();
    });
  });

const close = (server: Server) =>
  new Promise<void>((resolve) => {
    server.close(() => resolve());
    // Stops connections that are idle or still held by a running command.
    (
      server as Server & { closeAllConnections?: () => void }
    ).closeAllConnections?.();
  });

export async function start(
  env: NodeJS.ProcessEnv = process.env,
): Promise<RunningRunner> {
  const config = loadRunnerConfig(env);
  const server = createRunnerServer(config);
  if (process.platform !== 'win32') {
    await rm(config.socketPath, { force: true });
  }
  await listen(server, config.socketPath);
  if (process.platform !== 'win32') await chmod(config.socketPath, 0o600);
  logLine('runner listening');

  let relay: Server | undefined;
  if (config.apiSocketPath) {
    relay = createApiRelay(config.apiSocketPath);
    await listen(relay, config.relayPort, '127.0.0.1');
    logLine(`api relay listening port=${config.relayPort}`);
  }

  return {
    close: async () => {
      await Promise.all([close(server), relay ? close(relay) : undefined]);
    },
  };
}
