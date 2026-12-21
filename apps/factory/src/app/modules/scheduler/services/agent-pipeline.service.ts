import { Injectable, Logger } from '@nestjs/common';
import type { RoleSnapshot } from '../../../database/schema/factory-jobs/columns';
import {
  AGENT_ROLES,
  type AgentRole,
  type JobStatus,
  type WaitReason,
} from '../../../database/schema/shared/values';
import { BudgetReachedError } from '../../agents/errors/budget-reached.error';
import { ProjectNotPublicError } from '../../agents/errors/project-not-public.error';
import {
  FactoryAgentsService,
  type IntakeResult,
} from '../../agents/services/factory-agents.service';
import type { ResolvedRole } from '../../agents/types/agent-run';
import { JobLifecycleService } from '../../jobs/services/job-lifecycle.service';
import { JobsQueryService } from '../../jobs/services/jobs-query.service';
import { RunningWorkRegistry } from '../../jobs/services/running-work-registry.service';
import type { JobRow } from '../../jobs/types/job-rows';
import { isStaleJobError } from '../../jobs/utils/is-stale-job-error';
import { ProviderRateLimitedError } from '../../models/errors/provider-rate-limited.error';
import { ProviderUnavailableError } from '../../models/errors/provider-unavailable.error';
import { ModelsService } from '../../models/services/models.service';
import {
  FactoryProjectsService,
  type LinkedFactoryProject,
} from '../../projects/services/factory-projects.service';
import { GitHubClient } from '../../projects/types/github-client';
import {
  formatIssueComment,
  isFactoryComment,
} from '../utils/format-issue-comment';
import { isTransientOutage } from '../utils/is-transient-outage';

const NEEDS_INFO_POLL_MS = 60_000;
const OUTAGE_RETRY_MS = 30_000;
const MAX_OUTAGE_RETRIES = 5;

/** Runs the intake and spec agents for jobs that hold the `intake` or `spec` step. */
@Injectable()
export class AgentPipelineService {
  private readonly logger = new Logger(AgentPipelineService.name);
  private readonly active = new Set<string>();
  private readonly inFlight = new Set<Promise<void>>();
  private readonly lastPolled = new Map<string, number>();
  private readonly outages = new Map<
    string,
    { count: number; retryAt: number }
  >();

  constructor(
    private readonly projects: FactoryProjectsService,
    private readonly github: GitHubClient,
    private readonly agents: FactoryAgentsService,
    private readonly models: ModelsService,
    private readonly lifecycle: JobLifecycleService,
    private readonly queries: JobsQueryService,
    private readonly running: RunningWorkRegistry,
  ) {}

  /** Resolves every role now, so settings changed later never touch a job that already started. */
  async snapshotRoles(
    projectId: string,
    defaults: {
      defaultConnectionId?: string | null;
      defaultModel?: string | null;
    },
  ): Promise<Record<AgentRole, RoleSnapshot>> {
    const entries = await Promise.all(
      AGENT_ROLES.map(
        async (role) =>
          [
            role,
            await this.models.resolveRole(
              projectId,
              role,
              defaults.defaultConnectionId ?? null,
              defaults.defaultModel ?? null,
            ),
          ] as const,
      ),
    );
    return Object.fromEntries(entries) as Record<AgentRole, RoleSnapshot>;
  }

  /** Starts the agents for a job in the background; a job already being worked on is left alone. */
  launch(jobId: string): void {
    if (this.active.has(jobId)) return;
    this.active.add(jobId);
    const run = this.run(jobId)
      .catch((error: unknown) =>
        this.logger.warn(
          `Agent run failed job=${jobId} reason=${error instanceof Error ? error.name : 'error'}`,
        ),
      )
      .finally(() => {
        this.active.delete(jobId);
        this.inFlight.delete(run);
      });
    this.inFlight.add(run);
  }

  async whenIdle(): Promise<void> {
    while (this.inFlight.size > 0) {
      await Promise.allSettled([...this.inFlight]);
    }
  }

  /** Picks up jobs the agents left behind: after a restart, once a rate limit has passed, or when an author replied. */
  async resumeWork(jobs: JobRow[]): Promise<void> {
    for (const job of jobs) {
      if (job.status !== 'needs_info') this.lastPolled.delete(job.id);
      if (this.active.has(job.id)) continue;
      if (job.status === 'intake' || job.status === 'spec') {
        const waitingOnLimit = job.waitReason === 'provider_rate_limited';
        const outage = this.outages.get(job.id);
        if (outage && outage.retryAt > Date.now()) continue;
        if (
          job.waitReason === null ||
          (waitingOnLimit && !this.backedOff(job))
        ) {
          this.launch(job.id);
        }
      } else if (
        job.status === 'needs_info' &&
        job.waitReason === 'awaiting_author'
      ) {
        await this.resumeIfAuthorReplied(job);
      }
    }
  }

  private async run(jobId: string): Promise<void> {
    const controller = this.running.register(jobId);
    try {
      await this.execute(jobId, controller.signal);
      this.outages.delete(jobId);
    } catch (error) {
      await this.route(jobId, error);
    } finally {
      this.running.release(jobId, controller);
    }
  }

  private async execute(jobId: string, signal: AbortSignal): Promise<void> {
    let job = await this.queries.require(jobId);
    if (job.status !== 'intake' && job.status !== 'spec') return;
    const snapshot = job.settingsSnapshot;
    const linked = await this.projects.linkedProject(job.projectId);
    if (!linked) return;
    if (!snapshot?.roles) throw new ProviderUnavailableError();
    this.assertRolesUsable(linked, snapshot.roles);

    const issue = await this.github.getIssue(
      linked.host,
      linked.link.owner,
      linked.link.repo,
      job.issueNumber,
    );
    if (!issue || !issue.open || issue.pullRequest) {
      await this.close(job, 'issue_closed');
      return;
    }
    if (!issue.labels.includes(linked.link.label)) {
      await this.close(job, 'label_removed');
      return;
    }
    if (!(await this.projects.isLabelAuthorized(linked, job.issueNumber))) {
      await this.close(job, 'label_not_authorized');
      return;
    }
    const budgetUsd = snapshot.budgetUsd ?? null;
    let intake: IntakeResult | null;
    if (job.status === 'intake') {
      const comments = await this.github.getIssueComments(
        linked.host,
        linked.link.owner,
        linked.link.repo,
        job.issueNumber,
      );
      intake = await this.agents.runIntake(
        job,
        { title: issue.title, body: issue.body ?? '', comments },
        { role: this.requireRole(snapshot.roles.intake), budgetUsd },
      );
      if (signal.aborted) return;
      await this.announce(linked, job, intake);
      if (intake.verdict !== 'ACCEPT') return;
      job = await this.queries.require(jobId);
    } else {
      intake = await this.agents.latestIntake(jobId);
      if (!intake) throw new Error('missing intake result');
    }
    if (signal.aborted) return;
    await this.agents.runSpec(job, { title: issue.title }, intake, {
      role: this.requireRole(snapshot.roles.spec_writer),
      budgetUsd,
    });
  }

  /** Every role that names a connection must be usable on this machine and allowed for the host. */
  private assertRolesUsable(
    linked: LinkedFactoryProject,
    roles: Record<AgentRole, RoleSnapshot>,
  ): void {
    const usable = new Set(
      this.models
        .availableConnections(linked.host.allowedConnections)
        .map((connection) => connection.id),
    );
    for (const role of AGENT_ROLES) {
      const connectionId = roles[role].connectionId;
      if (connectionId && !usable.has(connectionId)) {
        throw new ProviderUnavailableError();
      }
    }
  }

  private requireRole(role: RoleSnapshot): ResolvedRole {
    if (!role.connectionId || !role.model) throw new ProviderUnavailableError();
    return {
      connectionId: role.connectionId,
      model: role.model,
      promptVersion: role.promptVersion,
    };
  }

  /** The only writes to GitHub: one comment, and removing the label on a rejection. */
  private async announce(
    { link, host }: LinkedFactoryProject,
    job: JobRow,
    intake: IntakeResult,
  ): Promise<void> {
    try {
      if (intake.verdict === 'NEEDS_INFO' && intake.question) {
        await this.github.postIssueComment(
          host,
          link.owner,
          link.repo,
          job.issueNumber,
          formatIssueComment(intake.question),
        );
      } else if (intake.verdict === 'REJECT') {
        await this.github.postIssueComment(
          host,
          link.owner,
          link.repo,
          job.issueNumber,
          formatIssueComment(intake.reason ?? intake.summary),
        );
        await this.github.removeIssueLabel(
          host,
          link.owner,
          link.repo,
          job.issueNumber,
          link.label,
        );
      }
    } catch (error) {
      this.logger.warn(
        `Issue update failed job=${job.id} reason=${error instanceof Error ? error.name : 'error'}`,
      );
      // Nobody would ever see the question, so waiting for an answer would hang.
      if (intake.verdict === 'NEEDS_INFO') {
        await this.move(job.id, 'needs_info', {
          to: 'closed',
          reasonCode: 'comment_failed',
        });
      }
    }
  }

  private async route(jobId: string, error: unknown): Promise<void> {
    const job = await this.queries.require(jobId).catch(() => null);
    if (!job || (job.status !== 'intake' && job.status !== 'spec')) return;
    const status = job.status as JobStatus;
    if (error instanceof ProviderUnavailableError) {
      await this.move(jobId, status, {
        to: 'needs_human',
        waitReason: 'provider_unavailable',
        reasonCode: 'provider_unavailable',
      });
    } else if (error instanceof ProviderRateLimitedError) {
      await this.move(jobId, status, {
        to: status,
        waitReason: 'provider_rate_limited',
        reasonCode: 'provider_rate_limited',
      });
    } else if (error instanceof ProjectNotPublicError) {
      await this.move(jobId, status, {
        to: 'paused',
        waitReason: 'project_not_public',
        reasonCode: 'project_not_public',
      });
    } else if (error instanceof BudgetReachedError) {
      await this.move(jobId, status, {
        to: 'needs_human',
        waitReason: 'budget_reached',
        reasonCode: 'budget_reached',
      });
    } else {
      if (isTransientOutage(error) && this.noteOutage(jobId)) {
        this.logger.warn(`Agent step waiting for a service job=${jobId}`);
        return;
      }
      this.logger.warn(
        `Agent step failed job=${jobId} reason=${error instanceof Error ? error.name : 'error'}`,
      );
      await this.move(jobId, status, {
        to: 'failed',
        reasonCode: 'agent_failed',
        note: error instanceof Error ? error.name : 'agent_failed',
      });
    }
  }

  /** Records a failed attempt; false once the retries are used up, so a permanent fault still ends the job. */
  private noteOutage(jobId: string): boolean {
    const count = (this.outages.get(jobId)?.count ?? 0) + 1;
    if (count > MAX_OUTAGE_RETRIES) {
      this.outages.delete(jobId);
      return false;
    }
    this.outages.set(jobId, { count, retryAt: Date.now() + OUTAGE_RETRY_MS });
    return true;
  }

  private close(job: JobRow, reasonCode: string): Promise<void> {
    return this.move(job.id, job.status as JobStatus, {
      to: 'closed',
      reasonCode,
    });
  }

  private backedOff(job: JobRow): boolean {
    const role = job.status === 'intake' ? 'intake' : 'spec_writer';
    const connectionId = job.settingsSnapshot?.roles?.[role].connectionId;
    return connectionId ? this.models.isBackedOff(connectionId) : false;
  }

  private async resumeIfAuthorReplied(job: JobRow): Promise<void> {
    const now = Date.now();
    if (now - (this.lastPolled.get(job.id) ?? 0) < NEEDS_INFO_POLL_MS) return;
    this.lastPolled.set(job.id, now);
    const linked = await this.projects.linkedProject(job.projectId);
    if (!linked) return;
    const { link, host } = linked;
    try {
      const [issue, comments, asked] = await Promise.all([
        this.github.getIssue(host, link.owner, link.repo, job.issueNumber),
        this.github.getIssueComments(
          host,
          link.owner,
          link.repo,
          job.issueNumber,
        ),
        this.lifecycle.lastEvent(job.id),
      ]);
      if (!issue || !issue.open || !issue.labels.includes(link.label)) {
        await this.close(job, 'issue_closed');
        return;
      }
      const questionAt = Math.max(
        asked?.createdAt.getTime() ?? 0,
        ...comments
          .filter((comment) => isFactoryComment(comment.body))
          .map((comment) => Date.parse(comment.createdAt))
          .filter(Number.isFinite),
      );
      const replied = comments.some(
        (comment) =>
          !isFactoryComment(comment.body) &&
          comment.author.toLowerCase() === issue.author.toLowerCase() &&
          Date.parse(comment.createdAt) > questionAt,
      );
      if (!asked || !replied) return;
      await this.move(job.id, 'needs_info', {
        to: 'intake',
        reasonCode: 'author_responded',
      });
      this.lastPolled.delete(job.id);
      this.launch(job.id);
    } catch (error) {
      this.logger.warn(
        `Reply check failed job=${job.id} reason=${error instanceof Error ? error.name : 'error'}`,
      );
    }
  }

  private async move(
    jobId: string,
    expectedStatus: JobStatus,
    change: {
      to: JobStatus;
      waitReason?: WaitReason;
      reasonCode: string;
      note?: string;
    },
  ): Promise<void> {
    try {
      await this.lifecycle.transition(jobId, {
        ...change,
        actor: 'system',
        expectedStatus,
      });
    } catch (error) {
      if (!isStaleJobError(error)) throw error;
    }
  }
}
