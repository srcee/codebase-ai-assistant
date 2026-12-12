import { pgTable } from 'drizzle-orm/pg-core';
import { columns } from './columns';
import { constraints } from './constraints';

/** Files a re-index found gone; kept with the job so the UI can show them, never logged. */
export const indexJobRemovedFiles = pgTable(
  'index_job_removed_files',
  columns,
  (table) => [...constraints(table)],
);
