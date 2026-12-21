import { sql } from 'drizzle-orm';
import { check } from 'drizzle-orm/pg-core';
import { AGENT_ROLES, USAGE_OUTCOMES, quoteList } from '../shared/values';
import type { Columns } from './columns';

export const constraints = (table: Columns) => [
  check(
    'factory_usage_role_check',
    sql`${table.role} in (${sql.raw(quoteList(AGENT_ROLES))})`,
  ),
  check(
    'factory_usage_outcome_check',
    sql`${table.outcome} in (${sql.raw(quoteList(USAGE_OUTCOMES))})`,
  ),
];
