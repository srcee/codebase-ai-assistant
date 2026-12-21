import type { BuildExtraConfigColumns } from 'drizzle-orm';
import { text, timestamp, uuid } from 'drizzle-orm/pg-core';
import { createdAt } from '../shared/columns';
import { factoryProjects } from '../factory-projects/table';

export const columns = {
  id: uuid('id').primaryKey().defaultRandom(),
  projectId: text('project_id')
    .notNull()
    .references(() => factoryProjects.assistantProjectId, {
      onDelete: 'cascade',
    }),
  role: text('role').notNull(),
  connectionId: text('connection_id').notNull(),
  model: text('model').notNull(),
  createdAt: createdAt(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
};

export type Columns = BuildExtraConfigColumns<
  'factory_role_models',
  typeof columns,
  'pg'
>;
