import type { BuildExtraConfigColumns } from 'drizzle-orm';
import {
  boolean,
  integer,
  jsonb,
  numeric,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { createdAt } from '../shared/columns';

export const columns = {
  assistantProjectId: text('assistant_project_id').primaryKey(),
  concurrency: integer('concurrency').notNull().default(1),
  checksCommand: text('checks_command').notNull().default(''),
  checkTimeoutSeconds: integer('check_timeout_seconds').notNull().default(900),
  checkEnvironment: jsonb('check_environment')
    .$type<Record<string, string>>()
    .notNull()
    .default({}),
  protectedPaths: jsonb('protected_paths')
    .$type<string[]>()
    .notNull()
    .default([]),
  worktreeRetentionHours: integer('worktree_retention_hours')
    .notNull()
    .default(24),
  defaultConnectionId: text('default_connection_id'),
  defaultModel: text('default_model'),
  budgetUsd: numeric('budget_usd', { precision: 12, scale: 6 }),
  autoStart: boolean('auto_start').notNull().default(false),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export type Columns = BuildExtraConfigColumns<
  'factory_project_settings',
  typeof columns,
  'pg'
>;
