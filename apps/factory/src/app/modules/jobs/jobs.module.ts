import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { FactoryProjectsModule } from '../projects/factory-projects.module';
import { JobsController } from './controllers/jobs.controller';
import { JobLifecycleService } from './services/job-lifecycle.service';
import { JobsQueryService } from './services/jobs-query.service';
import { JobsService } from './services/jobs.service';
import { JobWorktreeStore } from './services/job-worktree-store.service';
import { RunningWorkRegistry } from './services/running-work-registry.service';

@Module({
  imports: [DatabaseModule, FactoryProjectsModule],
  controllers: [JobsController],
  providers: [
    JobLifecycleService,
    JobsQueryService,
    JobsService,
    JobWorktreeStore,
    RunningWorkRegistry,
  ],
  exports: [
    JobLifecycleService,
    JobsQueryService,
    JobWorktreeStore,
    RunningWorkRegistry,
  ],
})
export class JobsModule {}
