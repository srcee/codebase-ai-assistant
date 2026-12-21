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
import { parseClaudeOutput } from './parse-claude-output';

const MCP_SERVER_NAME = 'codebase-ai';
const MCP_TOOLS = ['search', 'grep', 'list_scopes'];

/** Claude Code in print mode, driven through the role's own `anthropic-messages` connection. */
@Injectable()
export class ClaudeCodeRuntime implements AgentRuntime {
  readonly id = 'claude-code' as const;

  constructor(@Inject(RUNNER_PORT) private readonly runner: CommandRunner) {}

  async run(input: RuntimeRunInput): Promise<RuntimeRunResult> {
    const configDir = join(input.homeDir, '.claude');
    await mkdir(configDir, { recursive: true, mode: 0o700 });
    const args = [
      '-p',
      '--output-format',
      'json',
      '--max-turns',
      String(input.limits.maxTurns),
      '--no-session-persistence',
      '--permission-mode',
      'bypassPermissions',
    ];
    if (input.limits.budgetUsd !== null) {
      args.push(
        '--max-budget-usd',
        Math.max(0.01, input.limits.budgetUsd).toFixed(2),
      );
    }
    if (input.mcp) {
      const file = join(input.homeDir, 'mcp.json');
      await writeFile(
        file,
        JSON.stringify({ mcpServers: { [MCP_SERVER_NAME]: input.mcp } }),
        { mode: 0o600, flag: 'wx' },
      );
      args.push(
        '--mcp-config',
        file,
        '--strict-mcp-config',
        '--allowedTools',
        ...MCP_TOOLS.map((tool) => `mcp__${MCP_SERVER_NAME}__${tool}`),
      );
    }

    const result = await this.runner.exec({
      cwd: input.worktreePath,
      invocation: buildInvocation('claude', args),
      env: this.environment(input, configDir),
      stdin: input.instructions,
      timeoutMs: input.limits.timeoutMs,
      outputLimitBytes: input.limits.outputLimitBytes,
      signal: input.signal,
    });

    const outputBytes = Buffer.byteLength(result.output);
    const base = {
      aborted: result.aborted,
      durationMs: result.durationMs,
      outputBytes,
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
    return { ...base, ...parseClaudeOutput(result.output, result.exitCode) };
  }

  /** The runtime's own variables: the connection, never the user's shell or settings. */
  private environment(
    input: RuntimeRunInput,
    configDir: string,
  ): Record<string, string> {
    const { connection } = input;
    const key = connection.key ?? '';
    return {
      HOME: input.homeDir,
      CLAUDE_CONFIG_DIR: configDir,
      ANTHROPIC_BASE_URL: connection.baseUrl,
      ANTHROPIC_MODEL: input.model,
      ...(connection.auth.type === 'x-api-key'
        ? { ANTHROPIC_API_KEY: key }
        : { ANTHROPIC_AUTH_TOKEN: key || 'none' }),
      DISABLE_TELEMETRY: '1',
      DISABLE_ERROR_REPORTING: '1',
      DISABLE_AUTOUPDATER: '1',
      CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
    };
  }
}
