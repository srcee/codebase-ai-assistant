import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { asc, inArray } from 'drizzle-orm';
import type {
  RetrieveRequest,
  RetrieveScopesResponse,
  SourceKind,
} from '@codebase-ai/contracts';
import { DatabaseService, schema } from '@codebase-ai/server-database';
import { DisclosurePolicyService } from '../../privacy/services/disclosure-policy.service';
import type { DisclosableSources } from '../../privacy/types/disclosable-sources';
import { ProjectScopeService } from '../../projects/services/project-scope.service';

const { sources } = schema;

/** One fixed message, so a client cannot tell a private source from an unknown one. */
export const SOURCE_NOT_SHAREABLE_MESSAGE =
  'A requested source is not available for sharing.';

/** Decides which sources an external client may search or see; every answer goes through the disclosure policy. */
@Injectable()
export class ExternalScopeService {
  constructor(
    private readonly database: DatabaseService,
    private readonly projectScope: ProjectScopeService,
    private readonly policy: DisclosurePolicyService,
  ) {}

  /** No scope means every public project; naming a source that may not be shared gives 403. */
  async resolve(
    request: Pick<RetrieveRequest, 'sourceIds' | 'projectId'>,
  ): Promise<DisclosableSources> {
    const { sourceIds, projectId } = request;
    if (sourceIds !== undefined && projectId !== undefined) {
      throw new BadRequestException('Send either sourceIds or projectId.');
    }
    const requested =
      projectId !== undefined
        ? await this.projectScope.resolveSourceIds(projectId)
        : (sourceIds ?? (await this.publicSourceIds()));
    const disclosable = await this.policy.disclosableSources(
      'external_client',
      requested,
    );
    if (sourceIds !== undefined && disclosable.excludedCount > 0) {
      throw new ForbiddenException(SOURCE_NOT_SHAREABLE_MESSAGE);
    }
    return disclosable;
  }

  /** Public projects and their sources; private ones are not named, and nothing is listed while disclosure is off. */
  async listScopes(): Promise<RetrieveScopesResponse> {
    const projects = await this.policy.disclosableProjects('external_client');
    if (projects.length === 0) return { sources: [], projects: [] };
    const rows = await this.database.db
      .select({
        id: sources.id,
        projectId: sources.projectId,
        name: sources.name,
        kind: sources.kind,
      })
      .from(sources)
      .where(
        inArray(
          sources.projectId,
          projects.map((project) => project.id),
        ),
      )
      .orderBy(asc(sources.name), asc(sources.id));

    return {
      sources: rows.map((row) => ({
        id: row.id,
        name: row.name,
        kind: row.kind as SourceKind,
      })),
      projects: projects
        .map((project) => ({
          id: project.id,
          name: project.name,
          shareableSourceCount: rows.filter(
            (row) => row.projectId === project.id,
          ).length,
          excludedSourceCount: 0,
        }))
        .filter((project) => project.shareableSourceCount > 0),
    };
  }

  private async publicSourceIds(): Promise<string[]> {
    const projects = await this.policy.disclosableProjects('external_client');
    if (projects.length === 0) return [];
    const rows = await this.database.db
      .select({ id: sources.id })
      .from(sources)
      .where(
        inArray(
          sources.projectId,
          projects.map((project) => project.id),
        ),
      );
    return rows.map((row) => row.id);
  }
}
