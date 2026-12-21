import { index } from 'drizzle-orm/pg-core';
import type { Columns } from './columns';

export const indexes = (table: Columns) => [
  index('factory_usage_job_idx').on(table.jobId),
  index('factory_usage_project_idx').on(table.projectId, table.createdAt),
];
