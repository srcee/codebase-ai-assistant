import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type { ProjectResponse } from '@codebase-ai/contracts';
import { DatabaseService, schema } from '@codebase-ai/server-database';
import { BlobStoreService } from '../../document-ingestion/services/blob-store.service';
import type { CreateProjectDto } from '../dto/create-project.dto';
import type { UpdateProjectDto } from '../dto/update-project.dto';
import { toProjectResponse } from '../mappers/to-project-response';

const { projects, sources } = schema;

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly blobs: BlobStoreService,
  ) {}

  /** A new project is always private; only the privacy route changes the mode. */
  async create(request: CreateProjectDto): Promise<ProjectResponse> {
    const [row] = await this.database.db
      .insert(projects)
      .values({ name: request.name, description: request.description ?? null })
      .returning();
    this.logger.log(`Project created id=${row.id}`);
    return toProjectResponse(row);
  }

  async list(): Promise<ProjectResponse[]> {
    const rows = await this.database.db
      .select()
      .from(projects)
      .orderBy(asc(projects.name), asc(projects.createdAt));
    return rows.map(toProjectResponse);
  }

  async get(id: string): Promise<ProjectResponse> {
    const [row] = await this.database.db
      .select()
      .from(projects)
      .where(eq(projects.id, id));
    if (!row) throw new NotFoundException('Project not found.');
    return toProjectResponse(row);
  }

  async update(
    id: string,
    request: UpdateProjectDto,
  ): Promise<ProjectResponse> {
    const changes = {
      ...(request.name !== undefined ? { name: request.name } : {}),
      ...(request.description !== undefined
        ? { description: request.description }
        : {}),
    };
    if (Object.keys(changes).length === 0) return this.get(id);
    const [row] = await this.database.db
      .update(projects)
      .set(changes)
      .where(eq(projects.id, id))
      .returning();
    if (!row) throw new NotFoundException('Project not found.');
    return toProjectResponse(row);
  }

  /** Sources, their indexes, and their jobs cascade; uploaded originals are swept from the content store. */
  async remove(id: string): Promise<void> {
    const uploads = await this.database.db
      .select({ id: sources.id })
      .from(sources)
      .where(and(eq(sources.projectId, id), eq(sources.origin, 'upload')))
      .limit(1);
    const deleted = await this.database.db
      .delete(projects)
      .where(eq(projects.id, id))
      .returning({ id: projects.id });
    if (deleted.length === 0) throw new NotFoundException('Project not found.');
    this.logger.log(`Project deleted id=${id}`);
    if (uploads.length > 0) await this.blobs.sweepQuietly();
  }
}
