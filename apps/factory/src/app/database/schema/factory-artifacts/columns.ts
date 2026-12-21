import type { BuildExtraConfigColumns } from 'drizzle-orm';
import { jsonb, text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../shared/columns';
import { factoryJobs } from '../factory-jobs/table';
import { factoryRounds } from '../factory-rounds/table';

export const columns = {
  id: id(),
  jobId: uuid('job_id')
    .notNull()
    .references(() => factoryJobs.id, { onDelete: 'cascade' }),
  roundId: uuid('round_id').references(() => factoryRounds.id, {
    onDelete: 'set null',
  }),
  kind: text('kind').notNull(),
  verdict: text('verdict'),
  body: text('body').notNull(),
  evidencePaths: jsonb('evidence_paths').$type<string[]>(),
  filesLikelyTouched: jsonb('files_likely_touched').$type<string[]>(),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export type Columns = BuildExtraConfigColumns<
  'factory_artifacts',
  typeof columns,
  'pg'
>;
