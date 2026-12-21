import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { FactoryEgressModule } from '../egress/egress.module';
import { JobsModule } from '../jobs/jobs.module';
import { ModelsModule } from '../models/models.module';
import { FactoryAgentsService } from './services/factory-agents.service';

@Module({
  imports: [DatabaseModule, FactoryEgressModule, JobsModule, ModelsModule],
  providers: [FactoryAgentsService],
  exports: [FactoryAgentsService],
})
export class AgentsModule {}
