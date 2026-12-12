import { Module } from '@nestjs/common';
import { DatabaseModule } from '@codebase-ai/server-database';
import { CodebasesController } from './controllers/codebases.controller';
import { FoldersController } from './controllers/folders.controller';
import { FolderBrowserService } from './services/folder-browser.service';
import { PathPolicyService } from './services/path-policy.service';
import { CodebasesService } from './services/codebases.service';

@Module({
  imports: [DatabaseModule],
  controllers: [CodebasesController, FoldersController],
  providers: [PathPolicyService, CodebasesService, FolderBrowserService],
  exports: [PathPolicyService, CodebasesService, FolderBrowserService],
})
export class CodebasesModule {}
