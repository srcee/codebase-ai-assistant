import { z } from 'zod';

const MAX_TIMEOUT_MS = 4 * 60 * 60 * 1000;
const MAX_OUTPUT_BYTES = 32 * 1024 * 1024;

/** The JSON the factory sends to a runner; `signal` is carried by closing the connection. */
export const commandWireRequestSchema = z.object({
  cwd: z.string().min(1).max(4096),
  invocation: z.discriminatedUnion('kind', [
    z.object({
      kind: z.literal('shell'),
      command: z.string().min(1).max(100_000),
    }),
    z.object({
      kind: z.literal('exec'),
      file: z.string().min(1).max(4096),
      args: z.array(z.string().max(100_000)).max(256),
    }),
  ]),
  env: z.record(
    z.string().regex(/^[A-Za-z_][A-Za-z0-9_]{0,127}$/),
    z.string().max(65_536),
  ),
  stdin: z.string().max(4_000_000).optional(),
  timeoutMs: z.number().int().min(1000).max(MAX_TIMEOUT_MS),
  outputLimitBytes: z.number().int().min(1024).max(MAX_OUTPUT_BYTES),
});

export const commandWireResultSchema = z.object({
  exitCode: z.number().int().nullable(),
  timedOut: z.boolean(),
  aborted: z.boolean(),
  spawnFailed: z.boolean(),
  truncated: z.boolean(),
  output: z.string(),
  durationMs: z.number().nonnegative(),
});

export type CommandWireRequest = z.infer<typeof commandWireRequestSchema>;
