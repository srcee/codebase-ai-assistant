import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Logger,
  Post,
  UseGuards,
} from '@nestjs/common';
import type {
  GrepResponse,
  RetrieveResponse,
  RetrieveScopesResponse,
} from '@codebase-ai/contracts';
import { Credentials } from '../../../decorators/credentials.decorator';
import { CurrentCredential } from '../../../decorators/current-credential.decorator';
import type { RequestCredential } from '../../auth/types/request-credential';
import { GrepRequestDto } from '../dto/grep-request.dto';
import { RetrieveRequestDto } from '../dto/retrieve-request.dto';
import { ExternalDisclosureEnabledGuard } from '../guards/external-disclosure-enabled.guard';
import { toGrepResponse } from '../mappers/to-grep-response';
import { toRetrievedEvidence } from '../mappers/to-retrieved-evidence';
import { ExternalScopeService } from '../services/external-scope.service';
import { GrepService } from '../services/grep.service';
import { RetrievalService } from '../services/retrieval.service';

const tokenProject = (credential: RequestCredential): string | undefined =>
  credential.kind === 'retrieval' ? credential.projectId : undefined;

/** Evidence for external clients such as coding agents (decision 0018); only counts are logged. A retrieval token sees its own project only. */
@Controller('retrieve')
@UseGuards(ExternalDisclosureEnabledGuard)
@Credentials('main', 'factory', 'retrieval')
export class RetrieveController {
  private readonly logger = new Logger(RetrieveController.name);

  constructor(
    private readonly retrieval: RetrievalService,
    private readonly grepService: GrepService,
    private readonly scope: ExternalScopeService,
  ) {}

  @Get('scopes')
  async scopes(
    @CurrentCredential() credential: RequestCredential,
  ): Promise<RetrieveScopesResponse> {
    const scopes = await this.scope.listScopes(tokenProject(credential));
    const sourceCount = scopes.projects.flatMap((p) => p.sources).length;
    this.logger.log(
      `retrieve scopes projects=${scopes.projects.length} sources=${sourceCount}`,
    );
    return scopes;
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  async retrieve(
    @Body() body: RetrieveRequestDto,
    @CurrentCredential() credential: RequestCredential,
  ): Promise<RetrieveResponse> {
    const { sourceIds, projectOfSource } = await this.scope.resolve(
      body,
      tokenProject(credential),
    );
    const { chunks, candidateCount } =
      sourceIds.length === 0
        ? { chunks: [], candidateCount: 0 }
        : await this.retrieval.searchWithStats({
            query: body.query,
            sourceIds,
            limit: body.limit,
          });
    this.logger.log(`retrieve results=${chunks.length}`);
    const results = chunks.flatMap((chunk) => {
      const project = projectOfSource.get(chunk.sourceId);
      return project ? [toRetrievedEvidence(chunk, project)] : [];
    });
    return {
      results,
      candidateCount,
      truncated: candidateCount > results.length,
    };
  }

  /** Exhaustive line search in the code repositories of the allowed sources; the pattern is never logged. */
  @Post('grep')
  @HttpCode(HttpStatus.OK)
  async grep(
    @Body() body: GrepRequestDto,
    @CurrentCredential() credential: RequestCredential,
  ): Promise<GrepResponse> {
    const { sourceIds, projectOfSource } = await this.scope.resolve(
      body,
      tokenProject(credential),
    );
    const outcome = await this.grepService.search({
      pattern: body.pattern,
      mode: body.mode ?? 'exact',
      caseSensitive: body.caseSensitive ?? false,
      pathGlob: body.pathGlob,
      sourceIds,
    });
    this.logger.log(
      `retrieve grep hits=${outcome.totalHits} files=${outcome.fileCount}`,
    );
    return toGrepResponse(outcome, projectOfSource);
  }
}
