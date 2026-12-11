import { Module } from '@nestjs/common';
import { DatabaseModule } from '@codebase-ai/server-database';
import { EmbeddingsModule } from '../embeddings/embeddings.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { ProjectsModule } from '../projects/projects.module';
import { RetrieveController } from './controllers/retrieve.controller';
import { SearchController } from './controllers/search.controller';
import { ExternalDisclosureEnabledGuard } from './guards/external-disclosure-enabled.guard';
import { RetrievalDebugEnabledGuard } from './guards/retrieval-debug-enabled.guard';
import { ExternalScopeService } from './services/external-scope.service';
import { LexicalSearchService } from './services/lexical-search.service';
import { RetrievalService } from './services/retrieval.service';
import { SearchScopeService } from './services/search-scope.service';
import { VectorSearchService } from './services/vector-search.service';

@Module({
  imports: [DatabaseModule, EmbeddingsModule, PrivacyModule, ProjectsModule],
  controllers: [SearchController, RetrieveController],
  providers: [
    RetrievalDebugEnabledGuard,
    ExternalDisclosureEnabledGuard,
    VectorSearchService,
    LexicalSearchService,
    RetrievalService,
    SearchScopeService,
    ExternalScopeService,
  ],
  exports: [RetrievalService, SearchScopeService],
})
export class RetrievalModule {}
