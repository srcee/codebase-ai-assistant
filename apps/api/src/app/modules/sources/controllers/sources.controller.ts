import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import type {
  CodebaseResponse,
  DocumentCollectionResponse,
  IndexJobResponse,
} from '@codebase-ai/contracts';
import { IndexJobRunnerService } from '../../indexing/services/index-job-runner.service';
import { RelinkSourceDto } from '../dto/relink-source.dto';
import { ProjectSourcesService } from '../services/project-sources.service';

@Controller('sources/:id')
export class SourcesController {
  constructor(
    private readonly linked: ProjectSourcesService,
    private readonly runner: IndexJobRunnerService,
  ) {}

  /** Re-reads one source; only changed files are parsed and embedded. */
  @Post('index')
  @HttpCode(HttpStatus.ACCEPTED)
  index(@Param('id', ParseUUIDPipe) id: string): Promise<IndexJobResponse> {
    return this.runner.start(id);
  }

  /** Points a linked source at another folder; the next re-index embeds only files whose content changed. */
  @Put('location')
  relink(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: RelinkSourceDto,
  ): Promise<CodebaseResponse | DocumentCollectionResponse> {
    return this.linked.relink(id, body);
  }
}
