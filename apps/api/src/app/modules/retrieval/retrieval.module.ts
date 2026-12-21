import { Module } from '@nestjs/common';
import { DatabaseModule } from '@codebase-ai/server-database';
import { AuthModule } from '../auth/auth.module';
import { EmbeddingsModule } from '../embeddings/embeddings.module';
import { PrivacyModule } from '../privacy/privacy.module';
import { ProjectsModule } from '../projects/projects.module';
import { RetrievalTokensController } from './controllers/retrieval-tokens.controller';
import { RetrieveController } from './controllers/retrieve.controller';
import { SearchController } from './controllers/search.controller';
import { ExternalDisclosureEnabledGuard } from './guards/external-disclosure-enabled.guard';
import { RetrievalDebugEnabledGuard } from './guards/retrieval-debug-enabled.guard';
import { ExternalScopeService } from './services/external-scope.service';
import { GrepService } from './services/grep.service';
import { LexicalSearchService } from './services/lexical-search.service';
import { RetrievalService } from './services/retrieval.service';
import { VectorSearchService } from './services/vector-search.service';

@Module({
  imports: [
    AuthModule,
    DatabaseModule,
    EmbeddingsModule,
    PrivacyModule,
    ProjectsModule,
  ],
  controllers: [
    SearchController,
    RetrieveController,
    RetrievalTokensController,
  ],
  providers: [
    RetrievalDebugEnabledGuard,
    ExternalDisclosureEnabledGuard,
    VectorSearchService,
    LexicalSearchService,
    RetrievalService,
    GrepService,
    ExternalScopeService,
  ],
  exports: [RetrievalService],
})
export class RetrievalModule {}
