import { pgTable } from 'drizzle-orm/pg-core';
import { columns } from './columns';
import { constraints } from './constraints';

export const projects = pgTable('projects', columns, (table) => [
  ...constraints(table),
]);
