import { sql } from 'drizzle-orm';
import { check, foreignKey } from 'drizzle-orm/pg-core';
import { projects } from '../projects/table';
import type { Columns } from './columns';

export const constraints = (table: Columns) => [
  foreignKey({
    name: 'sources_project_id_projects_id_fk',
    columns: [table.projectId],
    foreignColumns: [projects.id],
  }).onDelete('cascade'),
  check(
    'sources_kind_check',
    sql`${table.kind} in ('code_repository', 'document_collection')`,
  ),
  check('sources_origin_check', sql`${table.origin} in ('folder', 'upload')`),
  // Uploaded sources live in the blob store; every other source is a folder on disk.
  check(
    'sources_canonical_path_check',
    sql`(${table.origin} = 'upload') = (${table.canonicalPath} is null)`,
  ),
  check(
    'sources_status_check',
    sql`${table.status} in ('registered', 'indexing', 'ready', 'failed')`,
  ),
];
