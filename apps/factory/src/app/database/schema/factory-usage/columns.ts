import type { BuildExtraConfigColumns } from 'drizzle-orm';
import { boolean, integer, numeric, text, uuid } from 'drizzle-orm/pg-core';
import { id, createdAt } from '../shared/columns';
import { factoryJobs } from '../factory-jobs/table';

export const columns = {
  id: id(),
  projectId: text('project_id').notNull(),
  jobId: uuid('job_id').references(() => factoryJobs.id, {
    onDelete: 'no action',
  }),
  round: integer('round'),
  role: text('role').notNull(),
  connectionId: text('connection_id').notNull(),
  model: text('model').notNull(),
  runtime: text('runtime'),
  promptVersion: text('prompt_version').notNull(),
  inputTokens: integer('input_tokens').notNull(),
  outputTokens: integer('output_tokens').notNull(),
  cacheReadTokens: integer('cache_read_tokens').notNull().default(0),
  cacheWriteTokens: integer('cache_write_tokens').notNull().default(0),
  durationMs: integer('duration_ms').notNull(),
  outcome: text('outcome').notNull(),
  cost: numeric('cost', { precision: 12, scale: 6 }).notNull(),
  costEstimated: boolean('cost_estimated').notNull().default(false),
  createdAt: createdAt(),
};

export type Columns = BuildExtraConfigColumns<
  'factory_usage',
  typeof columns,
  'pg'
>;
