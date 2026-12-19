import { Module } from '@nestjs/common';
import { FactoryDatabaseService } from './database.service';

@Module({
  providers: [FactoryDatabaseService],
  exports: [FactoryDatabaseService],
})
export class DatabaseModule {}
