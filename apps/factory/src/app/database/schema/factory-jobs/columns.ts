import type { BuildExtraConfigColumns } from 'drizzle-orm';
import { bigint, integer, jsonb, text, timestamp } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../shared/columns';
import type { AgentRole } from '../shared/values';

export interface RoleSnapshot {
  connectionId: string | null;
  model: string | null;
  promptVersion: string;
}

export interface JobSettingsSnapshot {
  concurrency: number;
  checksCommand: string;
  checkTimeoutSeconds: number;
  checkEnvironment: Record<string, string>;
  protectedPaths: string[];
  worktreeRetentionHours: number;
  defaultConnectionId?: string | null;
  defaultModel?: string | null;
  budgetUsd?: number | null;
  autoStart?: boolean;
  /** The connection, model, and prompt version each role had when the job started. */
  roles?: Record<AgentRole, RoleSnapshot>;
}

export const columns = {
  id: id(),
  projectId: text('project_id').notNull(),
  issueNumber: integer('issue_number').notNull(),
  issueTitle: text('issue_title').notNull(),
  status: text('status').notNull().default('queued'),
  waitReason: text('wait_reason'),
  risk: text('risk'),
  surfaces: jsonb('surfaces').$type<string[]>().notNull().default([]),
  branch: text('branch'),
  worktreePath: text('worktree_path'),
  prNumber: integer('pr_number'),
  settingsSnapshot: jsonb('settings_snapshot').$type<JobSettingsSnapshot>(),
  diskUsageBytes: bigint('disk_usage_bytes', { mode: 'number' }),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
  startedAt: timestamp('started_at', { withTimezone: true }),
  runRequestedAt: timestamp('run_requested_at', { withTimezone: true }),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
};

export type Columns = BuildExtraConfigColumns<
  'factory_jobs',
  typeof columns,
  'pg'
>;
