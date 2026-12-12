import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import type {
  CodebaseResponse,
  DocumentCollectionResponse,
} from '@codebase-ai/contracts';
import { AddSourceDto } from '../dto/add-source.dto';
import { ProjectSourcesService } from '../services/project-sources.service';

@Controller('projects/:id/sources')
export class ProjectSourcesController {
  constructor(private readonly linked: ProjectSourcesService) {}

  /** Links a folder picked in the folder browser, or creates an empty upload source; the response carries the path relative to its root. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  add(
    @Param('id', ParseUUIDPipe) projectId: string,
    @Body() body: AddSourceDto,
  ): Promise<CodebaseResponse | DocumentCollectionResponse> {
    return this.linked.add(projectId, body);
  }
}
