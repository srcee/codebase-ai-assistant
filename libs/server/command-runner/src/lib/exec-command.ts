import { spawn } from 'node:child_process';
import { baseEnvironment } from './base-environment';
import type { CommandRequest, CommandResult } from './command-types';
import { killProcessTree } from './process-tree';
import { RunnerAsRootError } from './runner-as-root.error';

/** Runs one command with a timeout, an output cap, and a trimmed environment; never rejects once started. */
export function execCommand(request: CommandRequest): Promise<CommandResult> {
  if (process.getuid?.() === 0) throw new RunnerAsRootError();
  const environment = { ...baseEnvironment(), ...request.env };
  return new Promise((resolve) => {
    const started = Date.now();
    const chunks: Buffer[] = [];
    let captured = 0;
    let truncated = false;
    let timedOut = false;
    let aborted = false;
    let settled = false;

    const options = {
      cwd: request.cwd,
      env: environment,
      detached: process.platform !== 'win32',
      windowsHide: true,
      stdio: [
        request.stdin === undefined ? 'ignore' : 'pipe',
        'pipe',
        'pipe',
      ] as ['ignore' | 'pipe', 'pipe', 'pipe'],
    };
    const child =
      request.invocation.kind === 'shell'
        ? spawn(request.invocation.command, { ...options, shell: true })
        : spawn(request.invocation.file, request.invocation.args, options);

    const finish = (result: Omit<CommandResult, 'durationMs'>) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      request.signal?.removeEventListener('abort', onAbort);
      resolve({ ...result, durationMs: Date.now() - started });
    };

    const collect = (chunk: Buffer) => {
      const room = request.outputLimitBytes - captured;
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
    child.stdout?.on('data', collect);
    child.stderr?.on('data', collect);

    if (request.stdin !== undefined && child.stdin) {
      child.stdin.on('error', () => undefined);
      child.stdin.end(request.stdin);
    }

    const timer = setTimeout(() => {
      timedOut = true;
      killProcessTree(child);
    }, request.timeoutMs);

    const onAbort = () => {
      aborted = true;
      killProcessTree(child);
    };
    if (request.signal?.aborted) onAbort();
    else request.signal?.addEventListener('abort', onAbort, { once: true });

    child.on('error', () =>
      finish({
        exitCode: null,
        timedOut,
        aborted,
        spawnFailed: true,
        truncated,
        output: '',
      }),
    );
    child.on('close', (code) =>
      finish({
        exitCode: code,
        timedOut,
        aborted,
        spawnFailed: false,
        truncated,
        output: Buffer.concat(chunks).toString('utf8'),
      }),
    );
  });
}
