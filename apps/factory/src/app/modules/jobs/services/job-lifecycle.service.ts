import { Injectable } from '@nestjs/common';
import { desc, eq, sql } from 'drizzle-orm';
import { factoryJobEvents } from '../../../database/schema/factory-job-events/table';
import { factoryJobs } from '../../../database/schema/factory-jobs/table';
import type {
  JobActor,
  JobStatus,
  WaitReason,
} from '../../../database/schema/shared/values';
import { FactoryDatabaseService } from '../../database/database.service';
import { ActiveJobExistsError } from '../errors/active-job-exists.error';
import { IllegalJobTransitionError } from '../errors/illegal-job-transition.error';
import { InvalidWaitReasonError } from '../errors/invalid-wait-reason.error';
import { JobNotFoundError } from '../errors/job-not-found.error';
import { JobStateConflictError } from '../errors/job-state-conflict.error';
import type { JobEventRow, JobPatch, JobRow } from '../types/job-rows';
import {
  acceptsWaitReason,
  canTransition,
  isTerminalStatus,
} from '../utils/job-transitions';

const MAX_NOTE_LENGTH = 500;

export interface OpenJobInput {
  projectId: string;
  issueNumber: number;
  issueTitle: string;
  actor: JobActor;
}

export interface TransitionInput {
  to: JobStatus;
  /** Defaults to none; statuses that need one refuse the move without it. */
  waitReason?: WaitReason | null;
  actor: JobActor;
  reasonCode: string;
  note?: string;
  /** Compare-and-set guards so two writers cannot both win. */
  expectedStatus?: JobStatus;
  expectedWaitReason?: WaitReason | null;
  patch?: JobPatch;
}

function isUniqueViolation(error: unknown): boolean {
  const candidate = error as { code?: string; cause?: { code?: string } };
  return candidate?.code === '23505' || candidate?.cause?.code === '23505';
}

const trimNote = (note?: string): string | null =>
  note ? note.slice(0, MAX_NOTE_LENGTH) : null;

/** The only writer of `factory_jobs.status` and `wait_reason`; every change writes its event in the same transaction. */
@Injectable()
export class JobLifecycleService {
  constructor(private readonly database: FactoryDatabaseService) {}

  async open(input: OpenJobInput): Promise<JobRow> {
    try {
      return await this.database.requireDatabase().transaction(async (tx) => {
        const [job] = await tx
          .insert(factoryJobs)
          .values({
            projectId: input.projectId,
            issueNumber: input.issueNumber,
            issueTitle: input.issueTitle,
            status: 'queued',
            waitReason: 'waiting_for_slot',
          })
          .returning();
        await tx.insert(factoryJobEvents).values({
          jobId: job.id,
          fromStatus: null,
          toStatus: 'queued',
          waitReason: 'waiting_for_slot',
          actor: input.actor,
          reasonCode: 'created',
          createdAt: sql`clock_timestamp()`,
        });
        return job;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ActiveJobExistsError();
      throw error;
    }
  }

  async transition(jobId: string, input: TransitionInput): Promise<JobRow> {
    return this.database.requireDatabase().transaction(async (tx) => {
      const [job] = await tx
        .select()
        .from(factoryJobs)
        .where(eq(factoryJobs.id, jobId))
        .for('update');
      if (!job) throw new JobNotFoundError();
      const from = job.status as JobStatus;
      if (
        (input.expectedStatus && input.expectedStatus !== from) ||
        (input.expectedWaitReason !== undefined &&
          input.expectedWaitReason !== job.waitReason)
      ) {
        throw new JobStateConflictError();
      }
      const waitReason = input.waitReason ?? null;
      const note = trimNote(input.note);
      let changed = waitReason !== job.waitReason;
      if (!changed && from === input.to) {
        // Staying put is only worth an event when it says something new.
        const [last] = await tx
          .select()
          .from(factoryJobEvents)
          .where(eq(factoryJobEvents.jobId, jobId))
          .orderBy(desc(factoryJobEvents.createdAt), desc(factoryJobEvents.id))
          .limit(1);
        changed =
          !last || last.reasonCode !== input.reasonCode || last.note !== note;
      }
      if (!canTransition(from, input.to, changed)) {
        throw new IllegalJobTransitionError(from, input.to);
      }
      if (!acceptsWaitReason(input.to, waitReason)) {
        throw new InvalidWaitReasonError(input.to, waitReason);
      }
      const [updated] = await tx
        .update(factoryJobs)
        .set({
          ...input.patch,
          status: input.to,
          waitReason,
          finishedAt: isTerminalStatus(input.to) ? new Date() : undefined,
        })
        .where(eq(factoryJobs.id, jobId))
        .returning();
      await tx.insert(factoryJobEvents).values({
        jobId,
        fromStatus: from,
        toStatus: input.to,
        waitReason,
        actor: input.actor,
        reasonCode: input.reasonCode,
        note,
        createdAt: sql`clock_timestamp()`,
      });
      return updated;
    });
  }

  /** Changes columns other than the status and wait reason, such as the pull request of a job. */
  async patchJob(jobId: string, patch: JobPatch): Promise<void> {
    await this.database
      .requireDatabase()
      .update(factoryJobs)
      .set(patch)
      .where(eq(factoryJobs.id, jobId));
  }

  async lastEvent(jobId: string): Promise<JobEventRow | undefined> {
    const [event] = await this.database
      .requireDatabase()
      .select()
      .from(factoryJobEvents)
      .where(eq(factoryJobEvents.jobId, jobId))
      .orderBy(desc(factoryJobEvents.createdAt), desc(factoryJobEvents.id))
      .limit(1);
    return event;
  }
}
