import { uniqueIndex } from 'drizzle-orm/pg-core';
import type { Columns } from './columns';

export const indexes = (table: Columns) => [
  uniqueIndex('factory_role_models_project_role_key').on(
    table.projectId,
    table.role,
  ),
];
