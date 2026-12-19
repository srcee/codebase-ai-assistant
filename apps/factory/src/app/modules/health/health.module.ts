import { Module } from '@nestjs/common';
import { FactoryHealthController } from './controllers/factory-health.controller';

@Module({ controllers: [FactoryHealthController] })
export class HealthModule {}
