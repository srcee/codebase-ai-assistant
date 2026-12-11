import { ForbiddenException, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import type {
  RetrieveRequest,
  RetrieveScopesResponse,
  SourceKind,
} from '@codebase-ai/contracts';
import { DatabaseService, schema } from '@codebase-ai/server-database';
import type { DisclosableSources } from '../../privacy/types/disclosable-sources';
import { DisclosurePolicyService } from '../../privacy/services/disclosure-policy.service';
import { SearchScopeService } from './search-scope.service';

const { projects, projectSources, sources } = schema;

/** One fixed message, so a client cannot tell a private source from an unknown one. */
export const SOURCE_NOT_SHAREABLE_MESSAGE =
  'A requested source is not available for sharing.';

/** Decides which sources an external client may search or see; every answer goes through the disclosure policy. */
@Injectable()
export class ExternalScopeService {
  constructor(
    private readonly database: DatabaseService,
    private readonly scope: SearchScopeService,
    private readonly policy: DisclosurePolicyService,
  ) {}

  /** No scope means every source; naming a source that may not be shared gives 403. */
  async resolve(
    request: Pick<RetrieveRequest, 'sourceIds' | 'projectId'>,
  ): Promise<DisclosableSources> {
    const unscoped =
      request.sourceIds === undefined && request.projectId === undefined;
    const requested = unscoped
      ? await this.allSourceIds()
      : await this.scope.resolve(request);
    const disclosable = await this.policy.disclosableSources(
      'external_client',
      requested,
    );
    if (request.sourceIds !== undefined && disclosable.excludedCount > 0) {
      throw new ForbiddenException(SOURCE_NOT_SHAREABLE_MESSAGE);
    }
    return disclosable;
  }

  async listScopes(): Promise<RetrieveScopesResponse> {
    const sourceRows = await this.database.db
      .select({ id: sources.id, name: sources.name, kind: sources.kind })
      .from(sources)
      .orderBy(asc(sources.name));
    const { sourceIds } = await this.policy.disclosableSources(
      'external_client',
      sourceRows.map((row) => row.id),
    );
    const shareable = new Set(sourceIds);

    const projectRows = await this.database.db
      .select({
        id: projects.id,
        name: projects.name,
        sourceId: projectSources.sourceId,
      })
      .from(projects)
      .leftJoin(projectSources, eq(projectSources.projectId, projects.id))
      .orderBy(asc(projects.name));
    const byProject = new Map<
      string,
      { name: string; shareable: number; total: number }
    >();
    for (const row of projectRows) {
      const entry = byProject.get(row.id) ?? {
        name: row.name,
        shareable: 0,
        total: 0,
      };
      if (row.sourceId !== null) {
        entry.total += 1;
        if (shareable.has(row.sourceId)) entry.shareable += 1;
      }
      byProject.set(row.id, entry);
    }

    return {
      sources: sourceRows
        .filter((row) => shareable.has(row.id))
        .map((row) => ({
          id: row.id,
          name: row.name,
          kind: row.kind as SourceKind,
        })),
      projects: [...byProject]
        .filter(([, entry]) => entry.shareable > 0)
        .map(([id, entry]) => ({
          id,
          name: entry.name,
          shareableSourceCount: entry.shareable,
          excludedSourceCount: entry.total - entry.shareable,
        })),
    };
  }

  private async allSourceIds(): Promise<string[]> {
    const rows = await this.database.db
      .select({ id: sources.id })
      .from(sources);
    return rows.map((row) => row.id);
  }
}
