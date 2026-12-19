import { check } from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';
import type { BuildExtraConfigColumns } from 'drizzle-orm';
import type { columns } from './columns';

type Table = BuildExtraConfigColumns<'factory_projects', typeof columns, 'pg'>;

export const constraints = (table: Table) => [
  check('factory_projects_owner_check', sql`length(trim(${table.owner})) > 0`),
  check('factory_projects_repo_check', sql`length(trim(${table.repo})) > 0`),
  check(
    'factory_projects_branch_check',
    sql`length(trim(${table.baseBranch})) > 0`,
  ),
  check('factory_projects_label_check', sql`length(trim(${table.label})) > 0`),
];
