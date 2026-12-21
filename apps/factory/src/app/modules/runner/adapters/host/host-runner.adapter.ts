import { Injectable } from '@nestjs/common';
import { execCommand } from '@codebase-ai/server-command-runner';
import type {
  CommandRunner,
  RunnerExecRequest,
  RunnerExecResult,
} from '../../types/command-runner';

/** Runs commands as the factory's own user; only for repositories a human trusts. */
@Injectable()
export class HostRunnerAdapter implements CommandRunner {
  exec(request: RunnerExecRequest): Promise<RunnerExecResult> {
    return execCommand(request);
  }
}
