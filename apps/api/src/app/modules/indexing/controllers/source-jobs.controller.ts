import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import type { IndexJobHistoryResponse } from '@codebase-ai/contracts';
import { IndexHistoryQueryDto } from '../dto/index-history-query.dto';
import { IndexJobsService } from '../services/index-jobs.service';

@Controller('sources/:id')
export class SourceJobsController {
  constructor(private readonly jobs: IndexJobsService) {}

  /** Past index runs of any source, newest first. */
  @Get('index-jobs')
  history(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: IndexHistoryQueryDto,
  ): Promise<IndexJobHistoryResponse> {
    return this.jobs.history(id, query.limit);
  }
}
