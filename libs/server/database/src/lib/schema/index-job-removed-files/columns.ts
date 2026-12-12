import type { BuildExtraConfigColumns } from 'drizzle-orm';
import { text, uuid } from 'drizzle-orm/pg-core';
import { id } from '../shared/columns';
import { indexJobs } from '../index-jobs/table';

export const columns = {
  id: id(),
  jobId: uuid('job_id')
    .notNull()
    .references(() => indexJobs.id, { onDelete: 'cascade' }),
  relativePath: text('relative_path').notNull(),
};

export type Columns = BuildExtraConfigColumns<
  'index_job_removed_files',
  typeof columns,
  'pg'
>;
