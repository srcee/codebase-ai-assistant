import type { BuildExtraConfigColumns } from 'drizzle-orm';
import { integer, jsonb, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { id } from '../shared/columns';
import { factoryJobs } from '../factory-jobs/table';

export interface DiffStats {
  files: number;
  additions: number;
  deletions: number;
}

export const columns = {
  id: id(),
  jobId: uuid('job_id')
    .notNull()
    .references(() => factoryJobs.id, { onDelete: 'cascade' }),
  roundNumber: integer('round_number').notNull(),
  trigger: text('trigger').notNull().default('initial'),
  gateResult: text('gate_result'),
  builderExit: text('builder_exit'),
  headSha: text('head_sha'),
  changedPaths: jsonb('changed_paths').$type<string[]>(),
  diffStats: jsonb('diff_stats').$type<DiffStats>(),
  startedAt: timestamp('started_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  finishedAt: timestamp('finished_at', { withTimezone: true }),
};

export type Columns = BuildExtraConfigColumns<
  'factory_rounds',
  typeof columns,
  'pg'
>;
