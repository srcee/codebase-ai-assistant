import { pgTable } from 'drizzle-orm/pg-core';
import { columns } from './columns';
import { constraints } from './constraints';
import { indexes } from './indexes';

export const factoryRoleModels = pgTable(
  'factory_role_models',
  columns,
  (table) => [...indexes(table), ...constraints(table)],
);
