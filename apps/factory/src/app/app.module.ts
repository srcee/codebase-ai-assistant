import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { FACTORY_CONFIG, loadFactoryConfig } from './config/factory-config';
import { FactoryApiTokenGuard } from './guards/factory-api-token.guard';
import { FactoryLoopbackGuard } from './guards/factory-loopback.guard';
import { AuthModule } from './modules/auth/auth.module';
import { DatabaseModule } from './modules/database/database.module';
import { GateModule } from './modules/gate/gate.module';
import { HealthModule } from './modules/health/health.module';
import { JobsModule } from './modules/jobs/jobs.module';
import { FactoryProjectsModule } from './modules/projects/factory-projects.module';
import { SchedulerModule } from './modules/scheduler/scheduler.module';
import { ProjectSettingsModule } from './modules/settings/project-settings.module';

@Global()
@Module({
  imports: [
    AuthModule,
    DatabaseModule,
    HealthModule,
    FactoryProjectsModule,
    ProjectSettingsModule,
    JobsModule,
    GateModule,
    SchedulerModule,
  ],
  providers: [
    { provide: FACTORY_CONFIG, useFactory: () => loadFactoryConfig() },
    { provide: APP_GUARD, useClass: FactoryLoopbackGuard },
    { provide: APP_GUARD, useClass: FactoryApiTokenGuard },
  ],
  exports: [FACTORY_CONFIG],
})
export class AppModule {}
