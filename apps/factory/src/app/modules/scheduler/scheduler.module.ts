import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { GateModule } from '../gate/gate.module';
import { JobsModule } from '../jobs/jobs.module';
import { FactoryProjectsModule } from '../projects/factory-projects.module';
import { ProjectSettingsModule } from '../settings/project-settings.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { SchedulerService } from './services/scheduler.service';

@Module({
  imports: [
    DatabaseModule,
    FactoryProjectsModule,
    GateModule,
    JobsModule,
    ProjectSettingsModule,
    WorkspaceModule,
  ],
  providers: [SchedulerService],
})
export class SchedulerModule {}
