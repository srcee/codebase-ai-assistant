import { pgTable } from 'drizzle-orm/pg-core';
import { columns } from './columns';
import { constraints } from './constraints';
import { indexes } from './indexes';

export const factoryJobEvents = pgTable(
  'factory_job_events',
  columns,
  (table) => [...indexes(table), ...constraints(table)],
);
