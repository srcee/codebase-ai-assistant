import { NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { type DatabaseService, schema } from '@codebase-ai/server-database';

/** Registration routes name the project a source joins; an unknown one gives 404. */
export async function requireProject(
  database: DatabaseService,
  projectId: string,
): Promise<void> {
  const [project] = await database.db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(eq(schema.projects.id, projectId));
  if (!project) throw new NotFoundException('Project not found.');
}
