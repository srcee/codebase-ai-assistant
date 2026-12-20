import { sql } from 'drizzle-orm';
import { index, uniqueIndex } from 'drizzle-orm/pg-core';
import { quoteList, TERMINAL_JOB_STATUSES } from '../shared/values';
import type { Columns } from './columns';

export const indexes = (table: Columns) => [
  index('factory_jobs_project_idx').on(table.projectId, table.createdAt),
  uniqueIndex('factory_jobs_one_active_per_issue_key')
    .on(table.projectId, table.issueNumber)
    .where(
      sql`${table.status} not in (${sql.raw(quoteList(TERMINAL_JOB_STATUSES))})`,
    ),
];
