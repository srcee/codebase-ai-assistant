import type { FactoryModelConnection } from '../../../config/factory-config';
import type { AgentRuntimeId } from '../../../database/schema/shared/values';
import type { ModelUsage } from '../../models/types/model-client';

/** The MCP server a coding agent starts to search the project's indexed code and documents. */
export interface RuntimeMcpServer {
  command: string;
  args: string[];
  env: Record<string, string>;
}

export interface RuntimeRunInput {
  worktreePath: string;
  /** A private directory for this run: the runtime's config, its MCP config, and the retrieval token. */
  homeDir: string;
  instructions: string;
  /** The role's own connection; the runtime never sees any other. */
  connection: FactoryModelConnection;
  model: string;
  limits: {
    timeoutMs: number;
    maxTurns: number;
    outputLimitBytes: number;
    /** Left to spend on the job, when it has a budget. */
    budgetUsd: number | null;
  };
  mcp: RuntimeMcpServer | null;
  signal?: AbortSignal;
}

export type RuntimeExitReason = 'completed' | 'max_turns' | 'timeout' | 'error';

export interface RuntimeRunResult {
  /** What the runtime says it did; untrusted text. */
  summary: string;
  /** From the runtime's own report; null when it reported none. */
  usage: ModelUsage | null;
  exitReason: RuntimeExitReason;
  rateLimited: boolean;
  aborted: boolean;
  durationMs: number;
  outputBytes: number;
}

/** A headless coding agent that edits a worktree. Runtimes run commands only through the runner. */
export interface AgentRuntime {
  readonly id: AgentRuntimeId;
  run(input: RuntimeRunInput): Promise<RuntimeRunResult>;
}

export type AgentRuntimeRegistry = Record<AgentRuntimeId, AgentRuntime>;

export const AGENT_RUNTIMES_TOKEN = Symbol('AGENT_RUNTIMES');
