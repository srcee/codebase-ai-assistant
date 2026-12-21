import {
  Injectable,
  UnprocessableEntityException,
  NotFoundException,
} from '@nestjs/common';
import type { JobStatus } from '../../../database/schema/shared/values';
import { FactoryProjectsService } from '../../projects/services/factory-projects.service';
import { JobStateConflictError } from '../errors/job-state-conflict.error';
import type { JobDetailResponse, JobResponse } from '../types/job-responses';
import type { JobRow } from '../types/job-rows';
import { JobLifecycleService } from './job-lifecycle.service';
import { JobsQueryService } from './jobs-query.service';
import { RunningWorkRegistry } from './running-work-registry.service';

@Injectable()
export class JobsService {
  constructor(
    private readonly projects: FactoryProjectsService,
    private readonly lifecycle: JobLifecycleService,
    private readonly queries: JobsQueryService,
    private readonly running: RunningWorkRegistry,
  ) {}

  async create(projectId: string, issueNumber: number): Promise<JobResponse> {
    const linked = await this.projects.requireLinkedProject(projectId);
    const issue = await this.projects.issue(linked, issueNumber);
    if (!issue) throw new NotFoundException('Issue not found');
    if (issue.pullRequest || !issue.open) {
      throw new UnprocessableEntityException('Issue is not an open issue');
    }
    if (!issue.labels.includes(linked.link.label)) {
      throw new UnprocessableEntityException(
        'Issue does not have the factory label',
      );
    }
    if (!(await this.projects.isLabelAuthorized(linked, issueNumber))) {
      throw new UnprocessableEntityException(
        'The factory label was not added by someone with triage or write access',
      );
    }
    const job = await this.lifecycle.open({
      projectId,
      issueNumber,
      issueTitle: issue.title,
      actor: 'human',
    });
    return this.queries.respond(job);
  }

  async list(projectId: string): Promise<JobResponse[]> {
    await this.projects.requirePublic(projectId);
    return this.queries.listForProject(projectId);
  }

  async get(jobId: string): Promise<JobDetailResponse> {
    const job = await this.queries.require(jobId);
    await this.projects.requirePublic(job.projectId);
    const detail = await this.queries.detail(job);
    const linked = job.prNumber
      ? await this.projects.linkedProject(job.projectId)
      : null;
    const prUrl = linked
      ? new URL(
          `${linked.link.owner}/${linked.link.repo}/pull/${job.prNumber}`,
          linked.host.webUrl.endsWith('/')
            ? linked.host.webUrl
            : `${linked.host.webUrl}/`,
        ).toString()
      : null;
    return { ...detail, prUrl };
  }

  /** Lets a queued job start even when the project's autoStart is off; limits still apply. */
  async run(jobId: string): Promise<JobResponse> {
    const job = await this.queries.require(jobId);
    await this.projects.requirePublic(job.projectId);
    if (job.status !== 'queued') throw new JobStateConflictError();
    const updated = await this.lifecycle.transition(jobId, {
      to: 'queued',
      waitReason: 'waiting_for_slot',
      actor: 'human',
      reasonCode: 'run_requested',
      expectedStatus: 'queued',
      patch: { runRequestedAt: new Date() },
    });
    return this.queries.respond(updated);
  }

  async pause(jobId: string): Promise<JobResponse> {
    const job = await this.queries.require(jobId);
    const updated = await this.lifecycle.transition(jobId, {
      to: 'paused',
      waitReason: 'paused_by_human',
      actor: 'human',
      reasonCode: 'paused_by_human',
      expectedStatus: job.status as JobStatus,
    });
    this.running.abort(jobId);
    return this.queries.respond(updated);
  }

  /** A resumed job waits for a slot again, so resuming never exceeds the limits; the scheduler reuses its worktree. */
  async resume(jobId: string): Promise<JobResponse> {
    const job = await this.queries.require(jobId);
    await this.projects.requirePublic(job.projectId);
    if (job.status === 'needs_human' && job.roundLimit !== null) {
      // A job stopped in the build loop continues with a fresh allowance of rounds when it hit the limit.
      const extra = job.settingsSnapshot?.maxRounds ?? 3;
      const updated = await this.lifecycle.transition(jobId, {
        to: 'build',
        actor: 'human',
        reasonCode: 'resumed_by_human',
        expectedStatus: 'needs_human',
        patch:
          job.waitReason === 'round_limit'
            ? { roundLimit: job.roundLimit + extra }
            : undefined,
      });
      return this.queries.respond(updated);
    }
    if (job.status !== 'paused') throw new JobStateConflictError();
    const updated = await this.lifecycle.transition(jobId, {
      to: 'queued',
      waitReason: 'waiting_for_slot',
      actor: 'human',
      reasonCode: 'resumed',
      expectedStatus: 'paused',
      patch: { runRequestedAt: new Date() },
    });
    return this.queries.respond(updated);
  }

  /** No privacy check: a job of a project that turned private must stay stoppable. */
  async reject(jobId: string, reason: string): Promise<JobResponse> {
    const job: JobRow = await this.queries.require(jobId);
    const updated = await this.lifecycle.transition(jobId, {
      to: 'rejected',
      actor: 'human',
      reasonCode: 'rejected_by_human',
      note: reason.trim(),
      expectedStatus: job.status as JobStatus,
    });
    this.running.abort(jobId);
    return this.queries.respond(updated);
  }
}
