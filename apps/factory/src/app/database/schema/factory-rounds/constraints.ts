import { sql } from 'drizzle-orm';
import { check } from 'drizzle-orm/pg-core';
import { GATE_RESULTS, quoteList } from '../shared/values';
import type { Columns } from './columns';

export const constraints = (table: Columns) => [
  check(
    'factory_rounds_gate_result_check',
    sql`${table.gateResult} is null or ${table.gateResult} in (${sql.raw(quoteList(GATE_RESULTS))})`,
  ),
  check('factory_rounds_round_number_check', sql`${table.roundNumber} > 0`),
];
