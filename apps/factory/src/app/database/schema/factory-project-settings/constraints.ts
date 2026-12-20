import { sql } from 'drizzle-orm';
import { check, foreignKey } from 'drizzle-orm/pg-core';
import { factoryProjects } from '../factory-projects/table';
import type { Columns } from './columns';

export const constraints = (table: Columns) => [
  foreignKey({
    name: 'factory_project_settings_project_fk',
    columns: [table.assistantProjectId],
    foreignColumns: [factoryProjects.assistantProjectId],
  }).onDelete('cascade'),
  check(
    'factory_project_settings_concurrency_check',
    sql`${table.concurrency} between 1 and 16`,
  ),
  check(
    'factory_project_settings_timeout_check',
    sql`${table.checkTimeoutSeconds} between 10 and 7200`,
  ),
  check(
    'factory_project_settings_retention_check',
    sql`${table.worktreeRetentionHours} between 0 and 720`,
  ),
];
