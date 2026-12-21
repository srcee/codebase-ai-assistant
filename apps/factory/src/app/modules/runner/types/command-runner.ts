import type {
  CommandRequest,
  CommandResult,
} from '@codebase-ai/server-command-runner';

export type RunnerExecRequest = CommandRequest;
export type RunnerExecResult = CommandResult;

/** Where repository and agent code executes: on the factory's host user, or in a runner container without the factory's secrets. */
export interface CommandRunner {
  exec(request: RunnerExecRequest): Promise<RunnerExecResult>;
}

export const RUNNER_PORT = Symbol('RUNNER_PORT');
