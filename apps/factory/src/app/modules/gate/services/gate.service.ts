import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import {
  RUNNER_PORT,
  type CommandRunner,
} from '../../runner/types/command-runner';
import { reservedEnvironmentNames } from '../../settings/utils/check-environment';
import { type GateOutcome, emptyOutcome } from '../types/gate-outcome';
import { buildGateEnvironment } from '../utils/gate-environment';

export interface GateRunInput {
  worktreePath: string;
  command: string;
  timeoutSeconds: number;
  declaredEnvironment: Record<string, string>;
  slot: number;
  signal?: AbortSignal;
}

/** Runs a checks command in a worktree through the runner, with a timeout, an output cap, and a trimmed environment. */
@Injectable()
export class GateService {
  private readonly logger = new Logger(GateService.name);

  constructor(
    @Inject(FACTORY_CONFIG) private readonly config: FactoryConfig,
    @Inject(RUNNER_PORT) private readonly runner: CommandRunner,
  ) {}

  async run(input: GateRunInput): Promise<GateOutcome> {
    if (input.command.trim().length === 0) {
      return emptyOutcome('error', 'not_configured');
    }
    const result = await this.runner.exec({
      cwd: input.worktreePath,
      invocation: { kind: 'shell', command: input.command },
      env: buildGateEnvironment({
        declared: input.declaredEnvironment,
        slot: input.slot,
        reserved: reservedEnvironmentNames(this.config),
      }),
      timeoutMs: input.timeoutSeconds * 1000,
      outputLimitBytes: this.config.gateOutputLimitBytes,
      signal: input.signal,
    });
    const common = {
      exitCode: result.exitCode,
      durationMs: result.durationMs,
      timedOut: result.timedOut,
      truncated: result.truncated,
      output: result.output,
    };
    const outcome = result.spawnFailed
      ? emptyOutcome('error', 'spawn_failed', {
          durationMs: result.durationMs,
        })
      : result.aborted
        ? emptyOutcome('error', 'aborted', common)
        : result.timedOut
          ? emptyOutcome('fail', 'timed_out', common)
          : result.exitCode === 0
            ? emptyOutcome('pass', 'passed', common)
            : emptyOutcome('fail', 'checks_failed', common);
    // The output is deliberately absent from logs.
    this.logger.log(
      `Gate finished result=${outcome.result} reason=${outcome.reason} exit=${outcome.exitCode ?? 'none'} duration=${outcome.durationMs}ms`,
    );
    return outcome;
  }
}
