import { unique } from 'drizzle-orm/pg-core';
import type { Columns } from './columns';

export const constraints = (table: Columns) => [
  unique('index_job_removed_files_job_path_key').on(
    table.jobId,
    table.relativePath,
  ),
];
