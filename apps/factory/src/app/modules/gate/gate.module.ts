import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { JobsModule } from '../jobs/jobs.module';
import { FactoryProjectsModule } from '../projects/factory-projects.module';
import { RunnerModule } from '../runner/runner.module';
import { ProjectSettingsModule } from '../settings/project-settings.module';
import { WorkspaceModule } from '../workspace/workspace.module';
import { GateController } from './controllers/gate.controller';
import { GateSlotService } from './services/gate-slot.service';
import { GateService } from './services/gate.service';
import { JobGateService } from './services/job-gate.service';
import { VerifyService } from './services/verify.service';

@Module({
  imports: [
    DatabaseModule,
    FactoryProjectsModule,
    JobsModule,
    ProjectSettingsModule,
    RunnerModule,
    WorkspaceModule,
  ],
  controllers: [GateController],
  providers: [GateService, GateSlotService, JobGateService, VerifyService],
  exports: [JobGateService, GateSlotService],
})
export class GateModule {}
