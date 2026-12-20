import type { BuildExtraConfigColumns } from 'drizzle-orm';
import { integer, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { id } from '../shared/columns';
import { factoryJobs } from '../factory-jobs/table';

export const columns = {
  id: id(),
  jobId: uuid('job_id')
    .notNull()
    .references(() => factoryJobs.id, { onDelete: 'cascade' }),
  roundNumber: integer('round_number').notNull(),
  gateResult: text('gate_result'),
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
