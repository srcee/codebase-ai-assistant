import { boolean, text, timestamp } from 'drizzle-orm/pg-core';

export const columns = {
  assistantProjectId: text('assistant_project_id').primaryKey(),
  hostId: text('host_id').notNull(),
  owner: text('owner').notNull(),
  repo: text('repo').notNull(),
  baseBranch: text('base_branch').notNull(),
  label: text('label').notNull().default('factory'),
  enabled: boolean('enabled').notNull().default(true),
  createdAt: timestamp('created_at', { withTimezone: true })
    .notNull()
    .defaultNow(),
  updatedAt: timestamp('updated_at', { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};
