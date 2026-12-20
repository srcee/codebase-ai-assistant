import { Injectable } from '@nestjs/common';
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  notInArray,
  sql,
} from 'drizzle-orm';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import { factoryJobEvents } from '../../../database/schema/factory-job-events/table';
import { factoryJobs } from '../../../database/schema/factory-jobs/table';
import { factoryRounds } from '../../../database/schema/factory-rounds/table';
import { TERMINAL_JOB_STATUSES } from '../../../database/schema/shared/values';
import { FactoryDatabaseService } from '../../database/database.service';
import { JobNotFoundError } from '../errors/job-not-found.error';
import {
  toArtifactResponse,
  toEventResponse,
  toJobResponse,
  toRoundResponse,
} from '../mappers/job.mapper';
import type { JobDetailResponse, JobResponse } from '../types/job-responses';
import type { JobRow } from '../types/job-rows';

const LIST_LIMIT = 200;

@Injectable()
export class JobsQueryService {
  constructor(private readonly database: FactoryDatabaseService) {}

  async require(jobId: string): Promise<JobRow> {
    const [job] = await this.database
      .requireDatabase()
      .select()
      .from(factoryJobs)
      .where(eq(factoryJobs.id, jobId));
    if (!job) throw new JobNotFoundError();
    return job;
  }

  async respond(job: JobRow): Promise<JobResponse> {
    const [{ count }] = await this.database
      .requireDatabase()
      .select({ count: sql<number>`count(*)::int` })
      .from(factoryRounds)
      .where(eq(factoryRounds.jobId, job.id));
    return toJobResponse(job, count);
  }

  async listForProject(projectId: string): Promise<JobResponse[]> {
    const db = this.database.requireDatabase();
    const jobs = await db
      .select()
      .from(factoryJobs)
      .where(eq(factoryJobs.projectId, projectId))
      .orderBy(desc(factoryJobs.createdAt))
      .limit(LIST_LIMIT);
    if (jobs.length === 0) return [];
    const counts = await db
      .select({
        jobId: factoryRounds.jobId,
        count: sql<number>`count(*)::int`,
      })
      .from(factoryRounds)
      .where(
        inArray(
          factoryRounds.jobId,
          jobs.map((job) => job.id),
        ),
      )
      .groupBy(factoryRounds.jobId);
    const byJob = new Map(counts.map((row) => [row.jobId, row.count]));
    return jobs.map((job) => toJobResponse(job, byJob.get(job.id) ?? 0));
  }

  async detail(job: JobRow): Promise<JobDetailResponse> {
    const db = this.database.requireDatabase();
    const [events, rounds, artifacts] = await Promise.all([
      db
        .select()
        .from(factoryJobEvents)
        .where(eq(factoryJobEvents.jobId, job.id))
        .orderBy(asc(factoryJobEvents.createdAt), asc(factoryJobEvents.id)),
      db
        .select()
        .from(factoryRounds)
        .where(eq(factoryRounds.jobId, job.id))
        .orderBy(asc(factoryRounds.roundNumber)),
      db
        .select()
        .from(factoryArtifacts)
        .where(eq(factoryArtifacts.jobId, job.id))
        .orderBy(asc(factoryArtifacts.createdAt)),
    ]);
    return {
      job: toJobResponse(job, rounds.length),
      events: events.map(toEventResponse),
      rounds: rounds.map(toRoundResponse),
      artifacts: artifacts.map(toArtifactResponse),
    };
  }

  /** Jobs that are not finished, oldest first. */
  openJobs(): Promise<JobRow[]> {
    return this.database
      .requireDatabase()
      .select()
      .from(factoryJobs)
      .where(notInArray(factoryJobs.status, [...TERMINAL_JOB_STATUSES]))
      .orderBy(asc(factoryJobs.createdAt));
  }

  /** Finished jobs whose worktree is still on disk. */
  finishedJobsWithWorktree(): Promise<JobRow[]> {
    return this.database
      .requireDatabase()
      .select()
      .from(factoryJobs)
      .where(
        and(
          inArray(factoryJobs.status, [...TERMINAL_JOB_STATUSES]),
          isNotNull(factoryJobs.worktreePath),
        ),
      );
  }
}
