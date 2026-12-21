import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module';
import { DatabaseModule } from '../database/database.module';
import { GateModule } from '../gate/gate.module';
import { JobsModule } from '../jobs/jobs.module';
import { ModelsModule } from '../models/models.module';
import { FactoryProjectsModule } from '../projects/factory-projects.module';
import { ReviewModule } from '../review/review.module';
import { ProjectSettingsModule } from '../settings/project-settings.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { AgentPipelineService } from './services/agent-pipeline.service';
import { BuildLoopService } from './services/build-loop.service';
import { PullRequestService } from './services/pull-request.service';
import { SchedulerService } from './services/scheduler.service';

@Module({
  imports: [
    DatabaseModule,
    FactoryProjectsModule,
    GateModule,
    JobsModule,
    ProjectSettingsModule,
    WorkspaceModule,
    AgentsModule,
    ModelsModule,
    ReviewModule,
  ],
  providers: [
    AgentPipelineService,
    BuildLoopService,
    PullRequestService,
    SchedulerService,
  ],
})
export class SchedulerModule {}
