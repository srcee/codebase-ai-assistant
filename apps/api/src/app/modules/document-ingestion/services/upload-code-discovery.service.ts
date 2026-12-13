import { Inject, Injectable } from '@nestjs/common';
import { asc, eq } from 'drizzle-orm';
import {
  APP_CONFIG,
  type AppConfig,
  type IngestionConfig,
} from '@codebase-ai/server-config';
import { DatabaseService, schema } from '@codebase-ai/server-database';
import { KNOWN_LANGUAGE_IDS } from '../../ingestion/constants/language-lookups';
import { ExclusionPolicyService } from '../../ingestion/services/exclusion-policy.service';
import type {
  DiscoveryEntry,
  SkippedEntry,
} from '../../ingestion/types/discovery-entry';
import type { SkipReason } from '../../ingestion/types/skip-reason';
import { decodeUtf8 } from '../../ingestion/utils/decode-utf8';
import { detectLanguage } from '../../ingestion/utils/detect-language';
import {
  createGitignoreLayer,
  type GitignoreLayer,
} from '../../ingestion/utils/gitignore-layers';
import { inspectContent } from '../../ingestion/utils/inspect-content';
import { BlobStoreService } from './blob-store.service';

const { documents } = schema;

const GITIGNORE_MAX_BYTES = 64 * 1024;

type UploadedRow = Pick<
  typeof documents.$inferSelect,
  'logicalPath' | 'blobHash' | 'sizeBytes'
>;

/** Lists the files of an uploaded code repository with the exclusions, .gitignore rules, and limits of a linked folder. */
@Injectable()
export class UploadCodeDiscoveryService {
  private readonly limits: IngestionConfig;
  private readonly enabledLanguages: ReadonlySet<string>;

  constructor(
    @Inject(APP_CONFIG) config: AppConfig,
    private readonly database: DatabaseService,
    private readonly blobs: BlobStoreService,
    private readonly exclusions: ExclusionPolicyService,
  ) {
    this.limits = config.ingestion;
    this.enabledLanguages = config.ingestion.languages
      ? new Set(config.ingestion.languages)
      : KNOWN_LANGUAGE_IDS;
  }

  async *discover(sourceId: string): AsyncGenerator<DiscoveryEntry> {
    const rows = (
      await this.database.db
        .select({
          logicalPath: documents.logicalPath,
          blobHash: documents.blobHash,
          sizeBytes: documents.sizeBytes,
        })
        .from(documents)
        .where(eq(documents.sourceId, sourceId))
        .orderBy(asc(documents.logicalPath))
    ).sort((a, b) =>
      a.logicalPath < b.logicalPath
        ? -1
        : a.logicalPath > b.logicalPath
          ? 1
          : 0,
    );
    const layers = await this.gitignoreLayers(rows);

    let indexedBytes = 0;
    for (const row of rows) {
      const path = row.logicalPath;
      const excluded = this.excludedBy(path, layers);
      if (excluded) {
        yield skipped(path, excluded);
        continue;
      }
      const language = detectLanguage(path);
      if (!language || !this.enabledLanguages.has(language)) {
        yield skipped(path, 'unsupported-extension');
        continue;
      }
      // The limits may have been lowered since the upload.
      if (row.sizeBytes > this.limits.maxFileBytes) {
        yield skipped(path, 'too-large');
        continue;
      }
      if (indexedBytes + row.sizeBytes > this.limits.maxTotalBytes) {
        yield skipped(path, 'total-size-limit');
        continue;
      }
      const bytes = await this.blobs.read(row.blobHash);
      const inspection = inspectContent(bytes, this.limits.chunkMaxChars);
      if (inspection.kind === 'skip') {
        yield skipped(path, inspection.reason);
        continue;
      }
      indexedBytes += bytes.length;
      yield {
        status: 'included',
        relativePath: path,
        language,
        sizeBytes: bytes.length,
        contentHash: row.blobHash,
        text: inspection.text,
      };
    }
  }

  /** A file inside an excluded directory is excluded too, as the folder walk never enters it. */
  private excludedBy(
    path: string,
    layers: readonly GitignoreLayer[],
  ): SkipReason | undefined {
    const segments = path.split('/');
    for (let depth = 1; depth < segments.length; depth++) {
      const reason = this.exclusions.reasonToExclude(
        segments.slice(0, depth).join('/'),
        true,
        layers,
        'code_repository',
      );
      if (reason) return reason;
    }
    return this.exclusions.reasonToExclude(
      path,
      false,
      layers,
      'code_repository',
    );
  }

  /** .gitignore is a hint only; an unreadable or oversized one is ignored. Shallow files come first. */
  private async gitignoreLayers(
    rows: readonly UploadedRow[],
  ): Promise<GitignoreLayer[]> {
    const files = rows
      .filter(
        (row) =>
          (row.logicalPath.split('/').pop() ?? '') === '.gitignore' &&
          row.sizeBytes <= GITIGNORE_MAX_BYTES,
      )
      .sort(
        (a, b) =>
          a.logicalPath.split('/').length - b.logicalPath.split('/').length,
      );
    const layers: GitignoreLayer[] = [];
    for (const file of files) {
      const content = decodeUtf8(await this.blobs.read(file.blobHash));
      if (content === undefined) continue;
      const base = file.logicalPath.split('/').slice(0, -1).join('/');
      layers.push(createGitignoreLayer(base, content));
    }
    return layers;
  }
}

function skipped(relativePath: string, reason: SkipReason): SkippedEntry {
  return { status: 'skipped', relativePath, kind: 'file', reason };
}
