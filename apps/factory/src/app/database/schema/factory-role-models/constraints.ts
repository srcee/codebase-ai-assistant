import { sql } from 'drizzle-orm';
import { check } from 'drizzle-orm/pg-core';
import { AGENT_ROLES, quoteList } from '../shared/values';
import type { Columns } from './columns';

export const constraints = (table: Columns) => [
  check(
    'factory_role_models_role_check',
    sql`${table.role} in (${sql.raw(quoteList(AGENT_ROLES))})`,
  ),
];
