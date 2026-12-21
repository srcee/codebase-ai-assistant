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
};
