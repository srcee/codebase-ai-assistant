import { sql } from 'drizzle-orm';
import { check } from 'drizzle-orm/pg-core';
import {
  BUILDER_EXITS,
  GATE_RESULTS,
  quoteList,
  ROUND_TRIGGERS,
} from '../shared/values';
import type { Columns } from './columns';

export const constraints = (table: Columns) => [
  check(
    'factory_rounds_gate_result_check',
    sql`${table.gateResult} is null or ${table.gateResult} in (${sql.raw(quoteList(GATE_RESULTS))})`,
  ),
  check(
    'factory_rounds_trigger_check',
    sql`${table.trigger} in (${sql.raw(quoteList(ROUND_TRIGGERS))})`,
  ),
  check(
    'factory_rounds_builder_exit_check',
    sql`${table.builderExit} is null or ${table.builderExit} in (${sql.raw(quoteList(BUILDER_EXITS))})`,
  ),
  check('factory_rounds_round_number_check', sql`${table.roundNumber} > 0`),
];
