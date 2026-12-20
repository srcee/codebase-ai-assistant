import { pgTable } from 'drizzle-orm/pg-core';
import { columns } from './columns';
import { constraints } from './constraints';

export const factoryProjectSettings = pgTable(
  'factory_project_settings',
  columns,
  (table) => [...constraints(table)],
);
