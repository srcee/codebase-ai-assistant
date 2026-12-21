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
import {
  type JobStatus,
  TERMINAL_JOB_STATUSES,
} from '../../../database/schema/shared/values';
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
import { factoryUsage } from '../../../database/schema/factory-usage/table';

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
    const costs = await this.costsByJob([job.id]);
    return toJobResponse(job, count, costs.get(job.id) ?? 0);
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
    const costs = await this.costsByJob(jobs.map((job) => job.id));
    return jobs.map((job) =>
      toJobResponse(job, byJob.get(job.id) ?? 0, costs.get(job.id) ?? 0),
    );
  }

  private async costsByJob(jobIds: string[]): Promise<Map<string, number>> {
    const rows = await this.database
      .requireDatabase()
      .select({
        jobId: factoryUsage.jobId,
        cost: sql<string>`sum(${factoryUsage.cost})::text`,
      })
      .from(factoryUsage)
      .where(inArray(factoryUsage.jobId, jobIds))
      .groupBy(factoryUsage.jobId);
    return new Map(rows.map((row) => [row.jobId as string, Number(row.cost)]));
  }

  async detail(job: JobRow): Promise<Omit<JobDetailResponse, 'prUrl'>> {
    const db = this.database.requireDatabase();
    const [events, rounds, artifacts, usage] = await Promise.all([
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
      db
        .select({
          role: factoryUsage.role,
          connectionId: factoryUsage.connectionId,
          model: factoryUsage.model,
          promptVersion: factoryUsage.promptVersion,
          calls: sql<number>`count(*)::int`,
          cost: sql<string>`sum(${factoryUsage.cost})::text`,
          estimated: sql<boolean>`bool_or(${factoryUsage.costEstimated})`,
        })
        .from(factoryUsage)
        .where(eq(factoryUsage.jobId, job.id))
        .groupBy(
          factoryUsage.role,
          factoryUsage.connectionId,
          factoryUsage.model,
          factoryUsage.promptVersion,
        )
        .orderBy(sql`min(${factoryUsage.createdAt})`),
    ]);
    const stepCosts = usage.map((row) => ({
      role: row.role,
      connectionId: row.connectionId,
      model: row.model,
      promptVersion: row.promptVersion,
      calls: row.calls,
      costUsd: Number(row.cost),
      costEstimated: row.estimated,
    }));
    const costUsd = stepCosts.reduce((total, step) => total + step.costUsd, 0);
    return {
      job: toJobResponse(job, rounds.length, costUsd),
      events: events.map(toEventResponse),
      rounds: rounds.map(toRoundResponse),
      artifacts: artifacts.map(toArtifactResponse),
      costUsd,
      stepCosts,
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

  /** The status a job had when it was last paused, so a resume can continue at the same step. */
  async statusBeforePause(jobId: string): Promise<JobStatus | null> {
    const [event] = await this.database
      .requireDatabase()
      .select({ fromStatus: factoryJobEvents.fromStatus })
      .from(factoryJobEvents)
      .where(
        and(
          eq(factoryJobEvents.jobId, jobId),
          eq(factoryJobEvents.toStatus, 'paused'),
        ),
      )
      .orderBy(desc(factoryJobEvents.createdAt), desc(factoryJobEvents.id))
      .limit(1);
    return (event?.fromStatus as JobStatus | undefined) ?? null;
  }
}
