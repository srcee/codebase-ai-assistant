import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import type {
  DocumentSummary,
  Page,
  UploadDocumentsResponse,
} from '@codebase-ai/contracts';
import { PageQueryDto } from '../../chat/dto/page-query.dto';
import { CompleteUploadQueryDto } from '../dto/complete-upload-query.dto';
import { DocumentUploadsService } from '../services/document-uploads.service';
import type { UploadRequest } from '../types/upload-request';

/** Files of an uploaded source, code or documentation. */
@Controller('sources/:id/files')
export class SourceFilesController {
  constructor(private readonly uploads: DocumentUploadsService) {}

  @Get()
  list(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: PageQueryDto,
  ): Promise<Page<DocumentSummary>> {
    return this.uploads.list(id, query);
  }

  /** multipart/form-data: a `path` field before each `file` part. `?complete=true` on the last batch starts one index job. */
  @Post()
  upload(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: CompleteUploadQueryDto,
    @Req() request: UploadRequest,
  ): Promise<UploadDocumentsResponse> {
    return this.uploads.upload(id, request, query.complete === 'true');
  }

  @Delete(':fileId')
  @HttpCode(HttpStatus.NO_CONTENT)
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('fileId', ParseUUIDPipe) fileId: string,
  ): Promise<void> {
    return this.uploads.remove(id, fileId);
  }
}
