import { sql } from 'drizzle-orm';
import { check } from 'drizzle-orm/pg-core';
import {
  ARTIFACT_KINDS,
  GATE_RESULTS,
  INTAKE_VERDICTS,
  quoteList,
  REVIEW_VERDICTS,
} from '../shared/values';
import type { Columns } from './columns';

export const constraints = (table: Columns) => [
  check(
    'factory_artifacts_kind_check',
    sql`${table.kind} in (${sql.raw(quoteList(ARTIFACT_KINDS))})`,
  ),
  check(
    'factory_artifacts_verdict_check',
    sql`${table.verdict} is null or ${table.verdict} in (${sql.raw(quoteList([...GATE_RESULTS, ...INTAKE_VERDICTS, ...REVIEW_VERDICTS]))})`,
  ),
];
