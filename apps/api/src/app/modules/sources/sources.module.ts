import { Module } from '@nestjs/common';
import { DatabaseModule } from '@codebase-ai/server-database';
import { CodebasesModule } from '../codebases/codebases.module';
import { DocumentCollectionsModule } from '../document-collections/document-collections.module';
import { IndexingModule } from '../indexing/indexing.module';
import { ProjectSourcesController } from './controllers/project-sources.controller';
import { SourcesController } from './controllers/sources.controller';
import { ProjectSourcesService } from './services/project-sources.service';

@Module({
  imports: [
    DatabaseModule,
    CodebasesModule,
    DocumentCollectionsModule,
    IndexingModule,
  ],
  controllers: [ProjectSourcesController, SourcesController],
  providers: [ProjectSourcesService],
})
export class SourcesModule {}
