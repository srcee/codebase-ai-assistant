import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import {
  RUNNER_PORT,
  type CommandRunner,
} from '../../../runner/types/command-runner';
import type {
  AgentRuntime,
  RuntimeRunInput,
  RuntimeRunResult,
} from '../../types/agent-runtime';
import { buildInvocation } from '../../utils/build-invocation';
import { CODEX_KEY_VARIABLE, codexConfig } from './codex-config';
import { parseCodexEvents } from './parse-codex-events';

/** The Codex CLI in `exec` mode, driven through a generated provider for the role's `openai-chat` connection. */
@Injectable()
export class CodexRuntime implements AgentRuntime {
  readonly id = 'codex' as const;

  constructor(@Inject(RUNNER_PORT) private readonly runner: CommandRunner) {}

  async run(input: RuntimeRunInput): Promise<RuntimeRunResult> {
    const codexHome = join(input.homeDir, '.codex');
    await mkdir(codexHome, { recursive: true, mode: 0o700 });
    await writeFile(join(codexHome, 'config.toml'), codexConfig(input), {
      mode: 0o600,
      flag: 'wx',
    });
    const args = ['exec', '--json', '--skip-git-repo-check', '-'];

    const result = await this.runner.exec({
      cwd: input.worktreePath,
      invocation: buildInvocation('codex', args),
      env: {
        HOME: input.homeDir,
        CODEX_HOME: codexHome,
        ...(input.connection.auth.type === 'none'
          ? {}
          : { [CODEX_KEY_VARIABLE]: input.connection.key ?? '' }),
      },
      stdin: input.instructions,
      timeoutMs: input.limits.timeoutMs,
      outputLimitBytes: input.limits.outputLimitBytes,
      signal: input.signal,
    });

    const base = {
      aborted: result.aborted,
      durationMs: result.durationMs,
      outputBytes: Buffer.byteLength(result.output),
    };
    if (result.timedOut) {
      return {
        ...base,
        summary: '',
        usage: null,
        exitReason: 'timeout',
        rateLimited: false,
      };
    }
    if (result.spawnFailed || result.aborted) {
      return {
        ...base,
        summary: '',
        usage: null,
        exitReason: 'error',
        rateLimited: false,
      };
    }
    return { ...base, ...parseCodexEvents(result.output, result.exitCode) };
  }
}
