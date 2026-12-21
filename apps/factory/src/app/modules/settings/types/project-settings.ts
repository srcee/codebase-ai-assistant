import type { AgentRuntimeId } from '../../../database/schema/shared/values';

export interface ProjectSettings {
  concurrency: number;
  checksCommand: string;
  checkTimeoutSeconds: number;
  checkEnvironment: Record<string, string>;
  protectedPaths: string[];
  worktreeRetentionHours: number;
  defaultConnectionId: string | null;
  defaultModel: string | null;
  budgetUsd: number | null;
  autoStart: boolean;
  /** Rounds of build, gate, and review before a job needs a human. */
  maxRounds: number;
  /** The code reviewer always runs; these switch the others off. */
  reviewSecurity: boolean;
  reviewUx: boolean;
  reviewUi: boolean;
  /** Null picks the runtime that speaks the builder connection's protocol. */
  builderRuntime: AgentRuntimeId | null;
  runtimeTimeoutSeconds: number;
  runtimeMaxTurns: number;
}

export const DEFAULT_PROJECT_SETTINGS: ProjectSettings = {
  concurrency: 1,
  checksCommand: '',
  checkTimeoutSeconds: 900,
  checkEnvironment: {},
  protectedPaths: [],
  worktreeRetentionHours: 24,
  defaultConnectionId: null,
  defaultModel: null,
  budgetUsd: null,
  autoStart: false,
  maxRounds: 3,
  reviewSecurity: true,
  reviewUx: true,
  reviewUi: true,
  builderRuntime: null,
  runtimeTimeoutSeconds: 1800,
  runtimeMaxTurns: 60,
};
