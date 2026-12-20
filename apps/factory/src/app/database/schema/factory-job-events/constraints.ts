import { sql } from 'drizzle-orm';
import { check } from 'drizzle-orm/pg-core';
import {
  JOB_ACTORS,
  JOB_STATUSES,
  quoteList,
  WAIT_REASONS,
} from '../shared/values';
import type { Columns } from './columns';

export const constraints = (table: Columns) => [
  check(
    'factory_job_events_from_status_check',
    sql`${table.fromStatus} is null or ${table.fromStatus} in (${sql.raw(quoteList(JOB_STATUSES))})`,
  ),
  check(
    'factory_job_events_to_status_check',
    sql`${table.toStatus} in (${sql.raw(quoteList(JOB_STATUSES))})`,
  ),
  check(
    'factory_job_events_wait_reason_check',
    sql`${table.waitReason} is null or ${table.waitReason} in (${sql.raw(quoteList(WAIT_REASONS))})`,
  ),
  check(
    'factory_job_events_actor_check',
    sql`${table.actor} in (${sql.raw(quoteList(JOB_ACTORS))})`,
  ),
  check(
    'factory_job_events_reason_code_check',
    sql`length(trim(${table.reasonCode})) > 0`,
  ),
];
