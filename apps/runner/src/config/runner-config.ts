import { z } from 'zod';

const envSchema = z.object({
  RUNNER_SOCKET: z.string().min(1).default('/run/runner/runner.sock'),
  RUNNER_WORK_ROOT: z.string().min(1).default('/work'),
  RUNNER_API_SOCKET: z.string().min(1).optional(),
  RUNNER_RELAY_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  RUNNER_MAX_CONCURRENT: z.coerce.number().int().min(1).max(64).default(16),
});

export interface RunnerConfig {
  socketPath: string;
  /** Commands may only run in a directory inside this root. */
  workRoot: string;
  /** Unix socket of the API relay; without it no loopback relay is started. */
  apiSocketPath?: string;
  relayPort: number;
  maxConcurrent: number;
}

export function loadRunnerConfig(
  env: NodeJS.ProcessEnv = process.env,
): RunnerConfig {
  const defined = Object.fromEntries(
    Object.entries(env).filter(
      ([, value]) => value !== undefined && value !== '',
    ),
  );
  const result = envSchema.safeParse(defined);
  if (!result.success) {
    throw new Error(
      `Invalid runner configuration: ${result.error.issues
        .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
        .join('; ')}`,
    );
  }
  const value = result.data;
  return {
    socketPath: value.RUNNER_SOCKET,
    workRoot: value.RUNNER_WORK_ROOT,
    apiSocketPath: value.RUNNER_API_SOCKET,
    relayPort: value.RUNNER_RELAY_PORT,
    maxConcurrent: value.RUNNER_MAX_CONCURRENT,
  };
}
