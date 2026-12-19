import { pgTable } from 'drizzle-orm/pg-core';
import { columns } from './columns';
import { constraints } from './constraints';

export const factoryProjects = pgTable('factory_projects', columns, (table) => [
  ...constraints(table),
]);
