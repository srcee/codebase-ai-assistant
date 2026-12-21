import type {
  CommandRunner,
  RunnerExecRequest,
  RunnerExecResult,
} from '../app/modules/runner/types/command-runner';

export const execResult = (
  overrides: Partial<RunnerExecResult> = {},
): RunnerExecResult => ({
  exitCode: 0,
  timedOut: false,
  aborted: false,
  spawnFailed: false,
  truncated: false,
  output: '',
  durationMs: 10,
  ...overrides,
});

/** A runner that records what it was asked to run and answers from a function. */
export class FakeRunner implements CommandRunner {
  readonly requests: RunnerExecRequest[] = [];

  constructor(
    private readonly answer: (
      request: RunnerExecRequest,
    ) => RunnerExecResult | Promise<RunnerExecResult> = () => execResult(),
  ) {}

  async exec(request: RunnerExecRequest): Promise<RunnerExecResult> {
    this.requests.push(request);
    return this.answer(request);
  }
}
