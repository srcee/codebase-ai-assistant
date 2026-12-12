import type { BuildExtraConfigColumns } from 'drizzle-orm';
import { text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { createdAt, id } from '../shared/columns';

export const columns = {
  id: id(),
  projectId: uuid('project_id').notNull(),
  name: text('name').notNull(),
  kind: text('kind').notNull().default('code_repository'),
  origin: text('origin').notNull().default('folder'),
  canonicalPath: text('canonical_path').unique(),
  status: text('status').notNull().default('registered'),
  lastIndexedCommit: text('last_indexed_commit'),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

export type Columns = BuildExtraConfigColumns<'sources', typeof columns, 'pg'>;
