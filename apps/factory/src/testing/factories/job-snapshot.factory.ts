import { Factory } from 'fishery';
import type {
  JobSettingsSnapshot,
  RoleSnapshot,
} from '../../app/database/schema/factory-jobs/columns';
import {
  AGENT_ROLES,
  type AgentRole,
} from '../../app/database/schema/shared/values';
import { PROMPT_VERSIONS } from '../../app/modules/agents/constants/prompt-versions';

export function roleSnapshots(
  connectionId: string | null,
  model: string | null,
): Record<AgentRole, RoleSnapshot> {
  return Object.fromEntries(
    AGENT_ROLES.map((role) => [
      role,
      { connectionId, model, promptVersion: PROMPT_VERSIONS[role] },
    ]),
  ) as Record<AgentRole, RoleSnapshot>;
}

export const jobSnapshotFactory = Factory.define<JobSettingsSnapshot>(() => ({
  concurrency: 1,
  checksCommand: 'npm test',
  checkTimeoutSeconds: 900,
  checkEnvironment: {},
  protectedPaths: [],
  worktreeRetentionHours: 24,
  defaultConnectionId: 'connection-1',
  defaultModel: 'model-1',
  budgetUsd: null,
  autoStart: true,
  roles: roleSnapshots('connection-1', 'model-1'),
}));
