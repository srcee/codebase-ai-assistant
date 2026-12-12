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
  RetrieveResponse,
  RetrieveScopesResponse,
} from '@codebase-ai/contracts';
import { RetrieveRequestDto } from '../dto/retrieve-request.dto';
import { ExternalDisclosureEnabledGuard } from '../guards/external-disclosure-enabled.guard';
import { toRetrievedEvidence } from '../mappers/to-retrieved-evidence';
import { ExternalScopeService } from '../services/external-scope.service';
import { RetrievalService } from '../services/retrieval.service';

/** Evidence for external clients such as coding agents (decision 0018); only counts are logged. */
@Controller('retrieve')
@UseGuards(ExternalDisclosureEnabledGuard)
export class RetrieveController {
  private readonly logger = new Logger(RetrieveController.name);

  constructor(
    private readonly retrieval: RetrievalService,
    private readonly scope: ExternalScopeService,
  ) {}

  @Get('scopes')
  async scopes(): Promise<RetrieveScopesResponse> {
    const scopes = await this.scope.listScopes();
    const sourceCount = scopes.projects.flatMap((p) => p.sources).length;
    this.logger.log(
      `retrieve scopes projects=${scopes.projects.length} sources=${sourceCount}`,
    );
    return scopes;
  }

  @Post()
  @HttpCode(HttpStatus.OK)
  async retrieve(@Body() body: RetrieveRequestDto): Promise<RetrieveResponse> {
    const { sourceIds, projectOfSource } = await this.scope.resolve(body);
    const chunks =
      sourceIds.length === 0
        ? []
        : await this.retrieval.search({ query: body.query, sourceIds });
    this.logger.log(`retrieve results=${chunks.length}`);
    return {
      results: chunks.flatMap((chunk) => {
        const project = projectOfSource.get(chunk.sourceId);
        return project ? [toRetrievedEvidence(chunk, project)] : [];
      }),
    };
  }
}
