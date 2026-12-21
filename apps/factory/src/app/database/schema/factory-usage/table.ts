import { pgTable } from 'drizzle-orm/pg-core';
import { columns } from './columns';
import { constraints } from './constraints';
import { indexes } from './indexes';

export const factoryUsage = pgTable('factory_usage', columns, (table) => [
  ...indexes(table),
  ...constraints(table),
]);
