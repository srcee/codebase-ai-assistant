import { basename } from 'node:path';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { and, eq, inArray, ne } from 'drizzle-orm';
import type {
  CodebaseResponse,
  DocumentCollectionResponse,
  RelinkSourceRequest,
  SourceKind,
} from '@codebase-ai/contracts';
import { DatabaseService, schema } from '@codebase-ai/server-database';
import { PathRejectedError } from '../../codebases/errors/path-rejected.error';
import { toCodebaseResponse } from '../../codebases/mappers/to-codebase-response';
import { CodebasesService } from '../../codebases/services/codebases.service';
import { FolderBrowserService } from '../../codebases/services/folder-browser.service';
import { PathPolicyService } from '../../codebases/services/path-policy.service';
import { relativeToAnyRoot } from '../../codebases/utils/relative-within';
import { toDocumentCollectionResponse } from '../../document-collections/mappers/to-document-collection-response';
import { DocumentCollectionsService } from '../../document-collections/services/document-collections.service';
import { requireProject } from '../../projects/utils/require-project';
import type { AddSourceDto } from '../dto/add-source.dto';

const { indexJobs, sources } = schema;

type SourceResponse = CodebaseResponse | DocumentCollectionResponse;

/** Adds sources to projects: folders picked in the folder browser (never a typed path) and empty upload sources. */
@Injectable()
export class ProjectSourcesService {
  private readonly logger = new Logger(ProjectSourcesService.name);

  constructor(
    private readonly database: DatabaseService,
    private readonly browser: FolderBrowserService,
    private readonly pathPolicy: PathPolicyService,
    private readonly codebases: CodebasesService,
    private readonly collections: DocumentCollectionsService,
  ) {}

  async add(projectId: string, request: AddSourceDto): Promise<SourceResponse> {
    if (request.origin === 'upload') return this.addUpload(projectId, request);
    await requireProject(this.database, projectId);
    const { canonicalPath } = await this.browser.resolveFolder(
      request.root ?? '',
      request.path ?? '',
    );
    // Registration applies the path policy of the kind again, including REPO_REQUIRE_GIT_DIR.
    return request.kind === 'code_repository'
      ? this.codebases.register({
          projectId,
          path: canonicalPath,
          ...(request.name ? { name: request.name } : {}),
        })
      : this.collections.registerFolder(
          projectId,
          request.name ?? (basename(canonicalPath) || 'documents'),
          canonicalPath,
        );
  }

  /** The files come later, in batches to POST /sources/:id/files. */
  private async addUpload(
    projectId: string,
    request: AddSourceDto,
  ): Promise<SourceResponse> {
    if (request.root !== undefined || request.path !== undefined) {
      throw new BadRequestException(
        'root and path are not allowed for an upload.',
      );
    }
    if (!request.name) throw new BadRequestException('name is required.');
    return request.kind === 'code_repository'
      ? this.codebases.registerUpload(projectId, request.name)
      : this.collections.registerUpload(projectId, request.name);
  }

  async relink(
    sourceId: string,
    request: RelinkSourceRequest,
  ): Promise<SourceResponse> {
    const [source] = await this.database.db
      .select()
      .from(sources)
      .where(eq(sources.id, sourceId));
    if (!source) throw new NotFoundException('Source not found.');
    if (source.origin !== 'folder') {
      throw new BadRequestException(
        'Only a linked source can be pointed at another folder.',
      );
    }
    const kind = source.kind as SourceKind;
    const { canonicalPath } = await this.browser.resolveFolder(
      request.root,
      request.path,
    );
    const resolved = await this.pathPolicy
      .resolve(canonicalPath, kind)
      .catch((error) => {
        if (error instanceof PathRejectedError) {
          throw new BadRequestException(error.message);
        }
        throw error;
      });

    const [active] = await this.database.db
      .select({ id: indexJobs.id })
      .from(indexJobs)
      .where(
        and(
          eq(indexJobs.sourceId, sourceId),
          inArray(indexJobs.status, ['queued', 'running']),
        ),
      )
      .limit(1);
    if (active) {
      throw new ConflictException(
        'An index job is active; wait for it to finish.',
      );
    }
    const [taken] = await this.database.db
      .select({ id: sources.id })
      .from(sources)
      .where(
        and(
          eq(sources.canonicalPath, resolved.canonicalPath),
          ne(sources.id, sourceId),
        ),
      );
    if (taken) throw new ConflictException('This folder is already linked.');

    const [row] = await this.database.db
      .update(sources)
      .set({ canonicalPath: resolved.canonicalPath })
      .where(eq(sources.id, sourceId))
      .returning();
    this.logger.log(`Source relinked id=${sourceId}`);
    const relativePath = relativeToAnyRoot(
      await this.pathPolicy.canonicalRoots(kind),
      row.canonicalPath,
    );
    return kind === 'code_repository'
      ? toCodebaseResponse(row, relativePath)
      : toDocumentCollectionResponse(row, relativePath);
  }
}
