import { sql } from 'drizzle-orm';
import { check } from 'drizzle-orm/pg-core';
import {
  JOB_RISKS,
  JOB_STATUSES,
  quoteList,
  TERMINAL_JOB_STATUSES,
  WAIT_REASONS,
} from '../shared/values';
import type { Columns } from './columns';

// Statuses where the job is not working must always say why.
const WAITING_STATUSES = [
  'queued',
  'needs_info',
  'awaiting_merge',
  'needs_human',
  'paused',
];

export const constraints = (table: Columns) => [
  check(
    'factory_jobs_status_check',
    sql`${table.status} in (${sql.raw(quoteList(JOB_STATUSES))})`,
  ),
  check(
    'factory_jobs_wait_reason_check',
    sql`${table.waitReason} is null or ${table.waitReason} in (${sql.raw(quoteList(WAIT_REASONS))})`,
  ),
  check(
    'factory_jobs_wait_reason_required_check',
    sql`${table.status} not in (${sql.raw(quoteList(WAITING_STATUSES))}) or ${table.waitReason} is not null`,
  ),
  check(
    'factory_jobs_terminal_wait_reason_check',
    sql`${table.status} not in (${sql.raw(quoteList(TERMINAL_JOB_STATUSES))}) or ${table.waitReason} is null`,
  ),
  check(
    'factory_jobs_risk_check',
    sql`${table.risk} is null or ${table.risk} in (${sql.raw(quoteList(JOB_RISKS))})`,
  ),
  check('factory_jobs_issue_number_check', sql`${table.issueNumber} > 0`),
];
