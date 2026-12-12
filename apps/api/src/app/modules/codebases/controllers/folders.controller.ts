import { Controller, Get, Query } from '@nestjs/common';
import type {
  FolderListingResponse,
  FolderRootsResponse,
} from '@codebase-ai/contracts';
import { FolderListingQueryDto } from '../dto/folder-listing-query.dto';
import { FolderBrowserService } from '../services/folder-browser.service';

/** Answers only on loopback with the token, like every route. */
@Controller('folders')
export class FoldersController {
  constructor(private readonly browser: FolderBrowserService) {}

  @Get('roots')
  async roots(): Promise<FolderRootsResponse> {
    return { roots: await this.browser.roots() };
  }

  @Get()
  list(@Query() query: FolderListingQueryDto): Promise<FolderListingResponse> {
    return this.browser.list(query.root, query.path ?? '');
  }
}
