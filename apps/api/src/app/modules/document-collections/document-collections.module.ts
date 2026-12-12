import { Module } from '@nestjs/common';
import { DatabaseModule } from '@codebase-ai/server-database';
import { CodebasesModule } from '../codebases/codebases.module';
import { DocumentIngestionModule } from '../document-ingestion/document-ingestion.module';
import { IndexingModule } from '../indexing/indexing.module';
import { IngestionModule } from '../ingestion/ingestion.module';
import { DocumentCollectionsController } from './controllers/document-collections.controller';
import { SourceFilesController } from './controllers/source-files.controller';
import { DocumentCollectionsService } from './services/document-collections.service';
import { DocumentUploadsService } from './services/document-uploads.service';
import { UploadReceiverService } from './services/upload-receiver.service';

@Module({
  imports: [
    DatabaseModule,
    CodebasesModule,
    DocumentIngestionModule,
    IndexingModule,
    IngestionModule,
  ],
  controllers: [DocumentCollectionsController, SourceFilesController],
  providers: [
    DocumentCollectionsService,
    DocumentUploadsService,
    UploadReceiverService,
  ],
  exports: [DocumentCollectionsService],
})
export class DocumentCollectionsModule {}
