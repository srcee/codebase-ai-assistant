import { pgTable } from 'drizzle-orm/pg-core';
import { columns } from './columns';
import { constraints } from './constraints';
import { indexes } from './indexes';

export const factoryArtifacts = pgTable(
  'factory_artifacts',
  columns,
  (table) => [...indexes(table), ...constraints(table)],
);
