import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { DatabaseService, schema } from '@codebase-ai/server-database';
import { requireProject } from '../utils/require-project';

const { projects, sources } = schema;

/** Resolves a project, and optionally a subset of its sources, to the ids that scope retrieval. */
@Injectable()
export class ProjectScopeService {
  constructor(private readonly database: DatabaseService) {}

  /** All sources of the project, or `sourceIds` when given; a source outside the project gives 400. */
  async resolveSourceIds(
    projectId: string,
    sourceIds?: readonly string[],
  ): Promise<string[]> {
    const [project] = await this.database.db
      .select({ id: projects.id })
      .from(projects)
      .where(eq(projects.id, projectId));
    if (!project) throw new NotFoundException('Project not found.');

    const requested =
      sourceIds === undefined ? undefined : [...new Set(sourceIds)];
    const rows = await this.database.db
      .select({ id: sources.id })
      .from(sources)
      .where(
        and(
          eq(sources.projectId, projectId),
          requested === undefined ? undefined : inArray(sources.id, requested),
        ),
      );
    if (requested !== undefined && rows.length !== requested.length) {
      throw new BadRequestException(
        'A requested source does not belong to the project.',
      );
    }
    return rows.map((row) => row.id);
  }

  /** Sources read from a folder on disk; uploaded sources are left out. */
  async resolveLinkedSourceIds(projectId: string): Promise<string[]> {
    await requireProject(this.database, projectId);
    const rows = await this.database.db
      .select({ id: sources.id })
      .from(sources)
      .where(
        and(eq(sources.projectId, projectId), eq(sources.origin, 'folder')),
      );
    return rows.map((row) => row.id);
  }
}
