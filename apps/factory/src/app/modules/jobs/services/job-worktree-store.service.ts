import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { factoryJobs } from '../../../database/schema/factory-jobs/table';
import { FactoryDatabaseService } from '../../database/database.service';

/** Writes worktree bookkeeping; status and wait reason stay with the lifecycle service. */
@Injectable()
export class JobWorktreeStore {
  constructor(private readonly database: FactoryDatabaseService) {}

  async clear(jobId: string): Promise<void> {
    await this.database
      .requireDatabase()
      .update(factoryJobs)
      .set({ worktreePath: null, diskUsageBytes: null })
      .where(eq(factoryJobs.id, jobId));
  }
}
