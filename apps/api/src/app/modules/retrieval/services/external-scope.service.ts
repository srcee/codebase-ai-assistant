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
import type {
  EvidenceProject,
  ExternalSearchScope,
} from '../types/external-search-scope';

const { sources } = schema;

/** One fixed message, so a client cannot tell a private project or source from an unknown one. */
export const NOT_SHAREABLE_MESSAGE =
  'The requested project or source is not available for sharing.';

/** Decides which sources an external client may search or see; every answer goes through the disclosure policy. */
@Injectable()
export class ExternalScopeService {
  constructor(
    private readonly database: DatabaseService,
    private readonly policy: DisclosurePolicyService,
  ) {}

  /** No scope means every public project; naming a project or source that may not be shared gives 403. A retrieval token's project is the only one it may name. */
  async resolve(
    request: Pick<RetrieveRequest, 'sourceIds' | 'projectId'>,
    tokenProjectId?: string,
  ): Promise<ExternalSearchScope> {
    const { sourceIds } = request;
    if (
      tokenProjectId !== undefined &&
      request.projectId !== undefined &&
      request.projectId !== tokenProjectId
    ) {
      throw new ForbiddenException(NOT_SHAREABLE_MESSAGE);
    }
    const projectId = request.projectId ?? tokenProjectId;
    if (sourceIds !== undefined && projectId === undefined) {
      throw new BadRequestException('Send projectId with sourceIds.');
    }
    const publicProjects =
      await this.policy.disclosableProjects('external_client');
    const chosen =
      projectId === undefined
        ? publicProjects
        : publicProjects.filter((project) => project.id === projectId);
    if (projectId !== undefined && chosen.length === 0) {
      throw new ForbiddenException(NOT_SHAREABLE_MESSAGE);
    }

    const rows = await this.sourcesOf(chosen.map((project) => project.id));
    if (sourceIds !== undefined) {
      const inProject = new Set(rows.map((row) => row.id));
      if (sourceIds.some((id) => !inProject.has(id))) {
        throw new ForbiddenException(NOT_SHAREABLE_MESSAGE);
      }
    }
    const wanted = new Set(sourceIds ?? rows.map((row) => row.id));

    const disclosable = await this.policy.disclosableSources(
      'external_client',
      [...wanted],
    );
    if (sourceIds !== undefined && disclosable.excludedCount > 0) {
      throw new ForbiddenException(NOT_SHAREABLE_MESSAGE);
    }
    const allowed = new Set(disclosable.sourceIds);
    const projectNames = new Map(
      chosen.map((project) => [project.id, project.name]),
    );
    const projectOfSource = new Map<string, EvidenceProject>(
      rows
        .filter((row) => allowed.has(row.id))
        .map((row) => [
          row.id,
          { id: row.projectId, name: projectNames.get(row.projectId) ?? '' },
        ]),
    );
    return { sourceIds: [...projectOfSource.keys()], projectOfSource };
  }

  /** Public projects and their sources; private ones are not named, and nothing is listed while disclosure is off. */
  async listScopes(tokenProjectId?: string): Promise<RetrieveScopesResponse> {
    const shared = await this.policy.disclosableProjects('external_client');
    const projects =
      tokenProjectId === undefined
        ? shared
        : shared.filter((project) => project.id === tokenProjectId);
    const rows = await this.sourcesOf(projects.map((project) => project.id));
    return {
      projects: projects.map((project) => ({
        id: project.id,
        name: project.name,
        sources: rows
          .filter((row) => row.projectId === project.id)
          .map((row) => ({ id: row.id, name: row.name, kind: row.kind })),
      })),
    };
  }

  private async sourcesOf(projectIds: readonly string[]) {
    if (projectIds.length === 0) return [];
    const rows = await this.database.db
      .select({
        id: sources.id,
        projectId: sources.projectId,
        name: sources.name,
        kind: sources.kind,
      })
      .from(sources)
      .where(inArray(sources.projectId, [...projectIds]))
      .orderBy(asc(sources.name), asc(sources.id));
    return rows.map((row) => ({ ...row, kind: row.kind as SourceKind }));
  }
}
