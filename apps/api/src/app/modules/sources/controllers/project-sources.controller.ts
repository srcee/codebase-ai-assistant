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
import { AddLinkedSourceDto } from '../dto/add-linked-source.dto';
import { LinkedSourcesService } from '../services/linked-sources.service';

@Controller('projects/:id/sources')
export class ProjectSourcesController {
  constructor(private readonly linked: LinkedSourcesService) {}

  /** Links a folder picked in the folder browser; the response carries the path relative to its root. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  add(
    @Param('id', ParseUUIDPipe) projectId: string,
    @Body() body: AddLinkedSourceDto,
  ): Promise<CodebaseResponse | DocumentCollectionResponse> {
    return this.linked.add(projectId, body);
  }
}
