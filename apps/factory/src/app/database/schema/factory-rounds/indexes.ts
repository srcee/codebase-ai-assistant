import { uniqueIndex } from 'drizzle-orm/pg-core';
import type { Columns } from './columns';

export const indexes = (table: Columns) => [
  uniqueIndex('factory_rounds_job_round_key').on(
    table.jobId,
    table.roundNumber,
  ),
];
