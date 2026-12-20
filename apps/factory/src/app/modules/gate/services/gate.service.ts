import { spawn } from 'node:child_process';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { reservedEnvironmentNames } from '../../settings/utils/check-environment';
import { GateAsRootError } from '../errors/gate-as-root.error';
import { type GateOutcome, emptyOutcome } from '../types/gate-outcome';
import { buildGateEnvironment } from '../utils/gate-environment';
import { killProcessTree } from '../utils/process-tree';

export interface GateRunInput {
  worktreePath: string;
  command: string;
  timeoutSeconds: number;
  declaredEnvironment: Record<string, string>;
  slot: number;
  signal?: AbortSignal;
}

/** Runs a checks command in a worktree as a child process with a timeout, an output cap, and a trimmed environment. */
@Injectable()
export class GateService {
  private readonly logger = new Logger(GateService.name);

  constructor(@Inject(FACTORY_CONFIG) private readonly config: FactoryConfig) {}

  run(input: GateRunInput): Promise<GateOutcome> {
    // Repository code never runs with elevated rights.
    if (process.getuid?.() === 0) throw new GateAsRootError();
    if (input.command.trim().length === 0) {
      return Promise.resolve(emptyOutcome('error', 'not_configured'));
    }
    const environment = buildGateEnvironment({
      declared: input.declaredEnvironment,
      slot: input.slot,
      reserved: reservedEnvironmentNames(this.config),
    });
    return new Promise((resolve) => {
      const started = Date.now();
      const chunks: Buffer[] = [];
      let captured = 0;
      let truncated = false;
      let timedOut = false;
      let aborted = false;
      let settled = false;

      const child = spawn(input.command, {
        cwd: input.worktreePath,
        env: environment,
        shell: true,
        detached: process.platform !== 'win32',
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      const finish = (outcome: GateOutcome) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        input.signal?.removeEventListener('abort', onAbort);
        // The output is deliberately absent from logs.
        this.logger.log(
          `Gate finished result=${outcome.result} reason=${outcome.reason} exit=${outcome.exitCode ?? 'none'} duration=${outcome.durationMs}ms`,
        );
        resolve(outcome);
      };

      const collect = (chunk: Buffer) => {
        const room = this.config.gateOutputLimitBytes - captured;
        if (room <= 0) {
          truncated = true;
          return;
        }
        if (chunk.length > room) {
          chunks.push(chunk.subarray(0, room));
          captured += room;
          truncated = true;
          return;
        }
        chunks.push(chunk);
        captured += chunk.length;
      };
      child.stdout.on('data', collect);
      child.stderr.on('data', collect);

      const timer = setTimeout(() => {
        timedOut = true;
        killProcessTree(child);
      }, input.timeoutSeconds * 1000);

      const onAbort = () => {
        aborted = true;
        killProcessTree(child);
      };
      if (input.signal?.aborted) onAbort();
      else input.signal?.addEventListener('abort', onAbort, { once: true });

      child.on('error', () =>
        finish(
          emptyOutcome('error', 'spawn_failed', {
            durationMs: Date.now() - started,
          }),
        ),
      );
      child.on('close', (code) => {
        const common = {
          exitCode: code,
          durationMs: Date.now() - started,
          timedOut,
          truncated,
          output: Buffer.concat(chunks).toString('utf8'),
        };
        if (aborted) finish(emptyOutcome('error', 'aborted', common));
        else if (timedOut) finish(emptyOutcome('fail', 'timed_out', common));
        else if (code === 0) finish(emptyOutcome('pass', 'passed', common));
        else finish(emptyOutcome('fail', 'checks_failed', common));
      });
    });
  }
}
