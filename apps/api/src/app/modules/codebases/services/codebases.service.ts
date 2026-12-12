import { basename } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import type {
  CreateCodebaseRequest,
  CodebaseResponse,
} from '@codebase-ai/contracts';
import { DatabaseService, schema } from '@codebase-ai/server-database';
import { requireProject } from '../../projects/utils/require-project';
import { PathRejectedError } from '../errors/path-rejected.error';
import { toCodebaseResponse } from '../mappers/to-codebase-response';
import { relativeToAnyRoot } from '../utils/relative-within';
import { PathPolicyService } from './path-policy.service';

const { sources } = schema;

const isCodebase = eq(sources.kind, 'code_repository');
const codebaseWithId = (id: string) => and(eq(sources.id, id), isCodebase);

@Injectable()
export class CodebasesService {
  private readonly logger = new Logger(CodebasesService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly pathPolicy: PathPolicyService,
  ) {}

  async register(request: CreateCodebaseRequest): Promise<CodebaseResponse> {
    await requireProject(this.database, request.projectId);
    const resolved = await this.pathPolicy
      .resolve(request.path)
      .catch((error) => {
        if (error instanceof PathRejectedError) {
          throw new BadRequestException(error.message);
        }
        throw error;
      });

    const [row] = await this.database.db
      .insert(sources)
      .values({
        projectId: request.projectId,
        name: request.name ?? (basename(resolved.canonicalPath) || 'codebase'),
        kind: 'code_repository',
        origin: 'folder',
        canonicalPath: resolved.canonicalPath,
      })
      .onConflictDoNothing({ target: sources.canonicalPath })
      .returning();
    if (!row) throw new ConflictException('Codebase is already registered.');
    this.logger.log(`Codebase registered id=${row.id}`);
    return toCodebaseResponse(row, resolved.relativePath);
  }

  /** Files are uploaded afterwards; their originals live in DATA_DIR. */
  async registerUpload(
    projectId: string,
    name: string,
  ): Promise<CodebaseResponse> {
    await requireProject(this.database, projectId);
    const [row] = await this.database.db
      .insert(sources)
      .values({
        projectId,
        name,
        kind: 'code_repository',
        origin: 'upload',
      })
      .returning();
    this.logger.log(`Upload codebase registered id=${row.id}`);
    return toCodebaseResponse(row, null);
  }

  async list(): Promise<CodebaseResponse[]> {
    const [rows, roots] = await Promise.all([
      this.database.db
        .select()
        .from(sources)
        .where(isCodebase)
        .orderBy(asc(sources.name), asc(sources.createdAt)),
      this.pathPolicy.canonicalRoots(),
    ]);
    return rows.map((row) =>
      toCodebaseResponse(row, relativeToAnyRoot(roots, row.canonicalPath)),
    );
  }

  async get(id: string): Promise<CodebaseResponse> {
    const [row] = await this.database.db
      .select()
      .from(sources)
      .where(codebaseWithId(id));
    if (!row) throw new NotFoundException('Codebase not found.');
    const roots = await this.pathPolicy.canonicalRoots();
    return toCodebaseResponse(row, relativeToAnyRoot(roots, row.canonicalPath));
  }

  /** Foreign keys cascade the delete to files, chunks, and jobs. */
  async remove(id: string): Promise<void> {
    const deleted = await this.database.db
      .delete(sources)
      .where(codebaseWithId(id))
      .returning({ id: sources.id });
    if (deleted.length === 0)
      throw new NotFoundException('Codebase not found.');
    this.logger.log(`Codebase deleted id=${id}`);
  }
}
