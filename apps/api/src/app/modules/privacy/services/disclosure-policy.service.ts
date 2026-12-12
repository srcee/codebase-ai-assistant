import { Inject, Injectable } from '@nestjs/common';
import { and, asc, eq, inArray } from 'drizzle-orm';
import type { DisclosureDestination } from '@codebase-ai/contracts';
import { APP_CONFIG, type AppConfig } from '@codebase-ai/server-config';
import { DatabaseService, schema } from '@codebase-ai/server-database';
import { DISCLOSURE_DESTINATIONS } from '../constants/disclosure-destinations';
import type { DisclosableProject } from '../types/disclosable-project';
import type { DisclosableSources } from '../types/disclosable-sources';

const { projects, sources } = schema;

/** The only code that decides whether source content may leave the machine (decisions 0017 and 0019). */
@Injectable()
export class DisclosurePolicyService {
  constructor(
    private readonly database: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** Projects whose mode the destination accepts; empty while the master switch is off. */
  async disclosableProjects(
    destination: DisclosureDestination,
  ): Promise<DisclosableProject[]> {
    if (!this.config.privacy.externalDisclosureEnabled) return [];
    return this.database.db
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(
        inArray(projects.privacyMode, [
          ...DISCLOSURE_DESTINATIONS[destination],
        ]),
      )
      .orderBy(asc(projects.name), asc(projects.id));
  }

  /** A source inherits the mode of its project. */
  async disclosableSources(
    destination: DisclosureDestination,
    sourceIds: readonly string[],
  ): Promise<DisclosableSources> {
    const requested = [...new Set(sourceIds)];
    if (
      !this.config.privacy.externalDisclosureEnabled ||
      requested.length === 0
    ) {
      return { sourceIds: [], excludedCount: requested.length };
    }
    const rows = await this.database.db
      .select({ id: sources.id })
      .from(sources)
      .innerJoin(projects, eq(projects.id, sources.projectId))
      .where(
        and(
          inArray(sources.id, requested),
          inArray(projects.privacyMode, [
            ...DISCLOSURE_DESTINATIONS[destination],
          ]),
        ),
      );
    const allowed = new Set(rows.map((row) => row.id));
    const disclosable = requested.filter((id) => allowed.has(id));
    return {
      sourceIds: disclosable,
      excludedCount: requested.length - disclosable.length,
    };
  }
}
