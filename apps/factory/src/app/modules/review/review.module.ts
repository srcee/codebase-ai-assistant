import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module';
import { DatabaseModule } from '../database/database.module';
import { ModelsModule } from '../models/models.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { ReviewersService } from './services/reviewers.service';
import { RoutingService } from './services/routing.service';

@Module({
  imports: [AgentsModule, DatabaseModule, ModelsModule, WorkspaceModule],
  providers: [ReviewersService, RoutingService],
  exports: [ReviewersService, RoutingService],
})
export class ReviewModule {}
