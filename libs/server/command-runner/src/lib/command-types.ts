export type CommandInvocation =
  | { kind: 'shell'; command: string }
  | { kind: 'exec'; file: string; args: string[] };

export interface CommandRequest {
  cwd: string;
  invocation: CommandInvocation;
  /** Added on top of the runner's own allowlisted environment. */
  env: Record<string, string>;
  stdin?: string;
  timeoutMs: number;
  outputLimitBytes: number;
  signal?: AbortSignal;
}

export interface CommandResult {
  exitCode: number | null;
  timedOut: boolean;
  aborted: boolean;
  spawnFailed: boolean;
  truncated: boolean;
  output: string;
  durationMs: number;
}
