import { Inject, Injectable } from '@nestjs/common';
import { and, inArray } from 'drizzle-orm';
import type { DisclosureDestination } from '@codebase-ai/contracts';
import { APP_CONFIG, type AppConfig } from '@codebase-ai/server-config';
import { DatabaseService, schema } from '@codebase-ai/server-database';
import { DISCLOSURE_DESTINATIONS } from '../constants/disclosure-destinations';
import type { DisclosableSources } from '../types/disclosable-sources';

const { sources } = schema;

/** The only code that decides whether source content may leave the machine (decision 0017). */
@Injectable()
export class DisclosurePolicyService {
  constructor(
    private readonly database: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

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
      .where(
        and(
          inArray(sources.id, requested),
          inArray(sources.privacyMode, [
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
