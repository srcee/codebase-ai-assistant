import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { FactoryProjectsModule } from '../projects/factory-projects.module';
import { ProjectSettingsController } from './controllers/project-settings.controller';
import { ProjectSettingsService } from './services/project-settings.service';

@Module({
  imports: [DatabaseModule, FactoryProjectsModule],
  controllers: [ProjectSettingsController],
  providers: [ProjectSettingsService],
  exports: [ProjectSettingsService],
})
export class ProjectSettingsModule {}
