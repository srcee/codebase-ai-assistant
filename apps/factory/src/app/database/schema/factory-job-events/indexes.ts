import { index } from 'drizzle-orm/pg-core';
import type { Columns } from './columns';

export const indexes = (table: Columns) => [
  index('factory_job_events_job_idx').on(table.jobId, table.createdAt),
];
