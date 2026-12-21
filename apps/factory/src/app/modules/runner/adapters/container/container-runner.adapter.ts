import { request } from 'node:http';
import { Inject, Injectable } from '@nestjs/common';
import { commandWireResultSchema } from '@codebase-ai/server-command-runner';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../../config/factory-config';
import { RunnerUnavailableError } from '../../errors/runner-unavailable.error';
import type {
  CommandRunner,
  RunnerExecRequest,
  RunnerExecResult,
} from '../../types/command-runner';

const RESPONSE_GRACE_MS = 30_000;

/** Sends commands to the runner container over a Unix socket that only the factory and the runner share. */
@Injectable()
export class ContainerRunnerAdapter implements CommandRunner {
  constructor(@Inject(FACTORY_CONFIG) private readonly config: FactoryConfig) {}

  exec(execRequest: RunnerExecRequest): Promise<RunnerExecResult> {
    const { signal, ...wire } = execRequest;
    const payload = JSON.stringify(wire);
    const started = Date.now();
    const stopped = (
      override: Partial<RunnerExecResult>,
    ): RunnerExecResult => ({
      exitCode: null,
      timedOut: false,
      aborted: false,
      spawnFailed: false,
      truncated: false,
      output: '',
      durationMs: Date.now() - started,
      ...override,
    });

    return new Promise((resolve, reject) => {
      let settled = false;
      const settle = (finish: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(guard);
        signal?.removeEventListener('abort', onAbort);
        finish();
      };

      const outgoing = request(
        {
          socketPath: this.config.runnerSocketPath,
          method: 'POST',
          path: '/exec',
          agent: false,
          headers: {
            'content-type': 'application/json',
            'content-length': Buffer.byteLength(payload),
          },
        },
        (incoming) => {
          const chunks: Buffer[] = [];
          incoming.on('data', (chunk: Buffer) => chunks.push(chunk));
          incoming.on('error', () =>
            settle(() => reject(new RunnerUnavailableError())),
          );
          incoming.on('end', () =>
            settle(() => {
              try {
                const parsed = commandWireResultSchema.parse(
                  JSON.parse(Buffer.concat(chunks).toString('utf8')),
                );
                if (incoming.statusCode !== 200) throw new Error('status');
                resolve(parsed);
              } catch {
                reject(new RunnerUnavailableError());
              }
            }),
          );
        },
      );

      // Closing the connection makes the runner stop the command and its children.
      const onAbort = () =>
        settle(() => {
          outgoing.destroy();
          resolve(stopped({ aborted: true }));
        });
      const guard = setTimeout(
        () =>
          settle(() => {
            outgoing.destroy();
            resolve(stopped({ timedOut: true }));
          }),
        wire.timeoutMs + RESPONSE_GRACE_MS,
      );
      outgoing.on('error', () =>
        settle(() => reject(new RunnerUnavailableError())),
      );
      if (signal?.aborted) onAbort();
      else signal?.addEventListener('abort', onAbort, { once: true });
      outgoing.end(payload);
    });
  }
}
