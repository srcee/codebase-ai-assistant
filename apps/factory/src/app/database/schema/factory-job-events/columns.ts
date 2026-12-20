import type { BuildExtraConfigColumns } from 'drizzle-orm';
import { text, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../shared/columns';
import { factoryJobs } from '../factory-jobs/table';

export const columns = {
  id: id(),
  jobId: uuid('job_id')
    .notNull()
    .references(() => factoryJobs.id, { onDelete: 'cascade' }),
  fromStatus: text('from_status'),
  toStatus: text('to_status').notNull(),
  waitReason: text('wait_reason'),
  actor: text('actor').notNull(),
  reasonCode: text('reason_code').notNull(),
  note: text('note'),
  createdAt: createdAt(),
};

export type Columns = BuildExtraConfigColumns<
  'factory_job_events',
  typeof columns,
  'pg'
>;
