import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { FactoryEgressModule } from '../egress/egress.module';
import { FactoryProjectsController } from './controllers/factory-projects.controller';
import { AssistantProjectsService } from './services/assistant-projects.service';
import { FactoryProjectsService } from './services/factory-projects.service';
import { FactoryProjectAvailabilityGuard } from './guards/factory-project-availability.guard';
import { GitHubRestAdapter } from './adapters/github-rest.adapter';
import { GitHubClient } from './types/github-client';

@Module({
  imports: [DatabaseModule, FactoryEgressModule],
  controllers: [FactoryProjectsController],
  providers: [
    AssistantProjectsService,
    FactoryProjectsService,
    FactoryProjectAvailabilityGuard,
    GitHubRestAdapter,
    { provide: GitHubClient, useExisting: GitHubRestAdapter },
  ],
  exports: [AssistantProjectsService, FactoryProjectsService, GitHubClient],
})
export class FactoryProjectsModule {}
