import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { GrepMode } from '@codebase-ai/contracts';
import { APP_CONFIG, type AppConfig } from '@codebase-ai/server-config';
import {
  DatabaseService,
  isStatementTimeoutError,
  schema,
} from '@codebase-ai/server-database';
import {
  GREP_LINE_MAX_CHARS,
  GREP_MAX_FILES,
  GREP_MAX_HITS,
  GREP_MAX_STATEMENT_MS,
} from '../constants/grep-limits';
import {
  INVALID_PATTERN_MESSAGE,
  PATTERN_TOO_SLOW_MESSAGE,
} from '../constants/grep-messages';
import {
  EMPTY_GREP_OUTCOME,
  type GrepFileHits,
  type GrepHit,
  type GrepOutcome,
} from '../types/grep-outcome';
import { buildLineMatcher } from '../utils/build-line-matcher';
import { globToRegex } from '../utils/glob-to-regex';
import { hasSqlState } from '../utils/has-sql-state';

const { chunks, sources, sourceFiles } = schema;

/** invalid_regular_expression, which also covers a pattern that is too complex. */
const INVALID_REGULAR_EXPRESSION = '2201B';

export interface GrepSearchRequest {
  pattern: string;
  mode: GrepMode;
  caseSensitive: boolean;
  /** Only indexed files whose path matches are searched. */
  pathGlob?: string;
  /** Only these sources are searched, and only the code repositories among them. */
  sourceIds: readonly string[];
}

interface HitsRow extends Record<string, unknown> {
  total_hits: number;
  file_count: number;
  matches: GrepHit[];
  files: GrepFileHits[];
}

/** Finds every line that matches, inside the given sources only (decision 0018). */
@Injectable()
export class GrepService {
  constructor(
    private readonly database: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  /** A pattern that cannot run answers 400 with a fixed message; the pattern is never echoed or logged. */
  async search(request: GrepSearchRequest): Promise<GrepOutcome> {
    const sourceIds = [...new Set(request.sourceIds)];
    if (sourceIds.length === 0) return EMPTY_GREP_OUTCOME;
    const globRegex =
      request.pathGlob === undefined
        ? undefined
        : globToRegex(request.pathGlob);
    const timeoutMs = Math.min(
      this.config.database.statementTimeoutMs,
      GREP_MAX_STATEMENT_MS,
    );

    try {
      return await this.database.db.transaction(async (tx) => {
        await tx.execute(
          sql`select set_config('statement_timeout', ${String(timeoutMs)}, true)`,
        );
        const { rows } = await tx.execute<HitsRow>(
          hitsQuery(request, sourceIds, globRegex),
        );
        const fileStates = await tx
          .select({
            status: sourceFiles.status,
            count: sql<number>`count(*)::int`,
          })
          .from(sourceFiles)
          .innerJoin(sources, eq(sources.id, sourceFiles.sourceId))
          .where(
            and(
              inArray(sourceFiles.sourceId, sourceIds),
              eq(sources.kind, 'code_repository'),
              globRegex === undefined ? undefined : onGlob(globRegex),
            ),
          )
          .groupBy(sourceFiles.status);
        const countOf = (status: string): number =>
          fileStates.find((row) => row.status === status)?.count ?? 0;
        const [row] = rows;
        return {
          matches: row.matches,
          totalHits: row.total_hits,
          fileCount: row.file_count,
          files: row.files,
          searchedFiles: countOf('indexed'),
          skippedPaths: countOf('skipped'),
          failedFiles: countOf('failed'),
        };
      });
    } catch (error) {
      if (isStatementTimeoutError(error)) {
        throw new BadRequestException(PATTERN_TOO_SLOW_MESSAGE);
      }
      if (hasSqlState(error, INVALID_REGULAR_EXPRESSION)) {
        throw new BadRequestException(INVALID_PATTERN_MESSAGE);
      }
      throw error;
    }
  }
}

const onGlob = (globRegex: string): SQL =>
  sql`${sourceFiles.relativePath} ~ ${globRegex}::text`;

/**
 * Splits each code chunk into lines and keeps the matching ones. Chunks overlap, so a line is
 * counted once per file. With a glob, `per_file` lists every indexed file it matches, with 0 hits
 * where the pattern is missing; without one it lists only files with hits.
 */
function hitsQuery(
  request: GrepSearchRequest,
  sourceIds: readonly string[],
  globRegex: string | undefined,
): SQL {
  const matcher = buildLineMatcher(
    request.pattern,
    request.mode,
    request.caseSensitive,
    sql`${chunks.content}`,
  );
  const chunkFilter = matcher.chunk ? sql` and ${matcher.chunk}` : sql``;
  const globFilter = globRegex ? sql` and ${onGlob(globRegex)}` : sql``;
  const perFile =
    globRegex === undefined
      ? sql`select hits.source_id, hits.source_name, hits.relative_path, count(*)::int as hit_count
          from hits
          group by hits.source_id, hits.source_name, hits.relative_path`
      : sql`select ${sourceFiles.sourceId} as source_id, ${sources.name} as source_name,
            ${sourceFiles.relativePath} as relative_path, count(hits.line_no)::int as hit_count
          from ${sourceFiles}
          inner join ${sources} on ${sources.id} = ${sourceFiles.sourceId}
          left join hits on hits.source_id = ${sourceFiles.sourceId}
            and hits.relative_path = ${sourceFiles.relativePath}
          where ${inArray(sourceFiles.sourceId, [...sourceIds])}
            and ${sources.kind} = 'code_repository'
            and ${sourceFiles.status} = 'indexed'
            and ${onGlob(globRegex)}
          group by ${sourceFiles.sourceId}, ${sources.name}, ${sourceFiles.relativePath}`;

  return sql`
    with hits as (
      select distinct on (${chunks.sourceId}, ${sourceFiles.relativePath}, lines.line_no)
        ${chunks.sourceId} as source_id,
        ${sources.name} as source_name,
        ${sourceFiles.relativePath} as relative_path,
        lines.line_no as line_no,
        left(lines.line_text, ${GREP_LINE_MAX_CHARS}) as line_text
      from ${chunks}
      inner join ${sourceFiles}
        on ${sourceFiles.id} = ${chunks.fileId} and ${sourceFiles.sourceId} = ${chunks.sourceId}
      inner join ${sources} on ${sources.id} = ${chunks.sourceId}
      cross join lateral (
        select t.line_text, (${chunks.startLine} + t.ordinal - 1)::int as line_no
        from regexp_split_to_table(${chunks.content}, chr(10)) with ordinality as t(line_text, ordinal)
      ) as lines
      where ${inArray(chunks.sourceId, [...sourceIds])}
        and ${sources.kind} = 'code_repository'
        and ${chunks.contentKind} = 'code'
        and ${chunks.startLine} is not null${chunkFilter}${globFilter}
        and ${matcher.line}
      order by ${chunks.sourceId}, ${sourceFiles.relativePath}, lines.line_no
    ),
    per_file as (${perFile})
    select
      (select count(*)::int from hits) as total_hits,
      (select count(*)::int from per_file where hit_count > 0) as file_count,
      coalesce((
        select json_agg(
          json_build_object(
            'sourceId', page.source_id, 'sourceName', page.source_name,
            'relativePath', page.relative_path, 'line', page.line_no, 'text', page.line_text
          )
          order by page.source_name, page.source_id, page.relative_path, page.line_no
        )
        from (
          select * from hits
          order by source_name, source_id, relative_path, line_no
          limit ${GREP_MAX_HITS}
        ) as page
      ), '[]'::json) as matches,
      coalesce((
        select json_agg(
          json_build_object(
            'sourceId', ranked.source_id, 'sourceName', ranked.source_name,
            'relativePath', ranked.relative_path, 'hits', ranked.hit_count
          )
          order by ranked.hit_count desc, ranked.source_name, ranked.source_id, ranked.relative_path
        )
        from (
          select * from per_file
          order by hit_count desc, source_name, source_id, relative_path
          limit ${GREP_MAX_FILES}
        ) as ranked
      ), '[]'::json) as files`;
}
