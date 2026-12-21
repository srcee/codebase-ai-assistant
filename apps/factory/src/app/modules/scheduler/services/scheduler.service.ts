import { basename } from 'node:path';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
  Optional,
} from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { FactoryDatabaseService } from '../../database/database.service';
import { JobGateService } from '../../gate/services/job-gate.service';
import { JobLifecycleService } from '../../jobs/services/job-lifecycle.service';
import { JobWorktreeStore } from '../../jobs/services/job-worktree-store.service';
import { JobsQueryService } from '../../jobs/services/jobs-query.service';
import { RunningWorkRegistry } from '../../jobs/services/running-work-registry.service';
import type { JobRow } from '../../jobs/types/job-rows';
import { interleaveByProject } from '../../jobs/utils/interleave-by-project';
import { isStaleJobError } from '../../jobs/utils/is-stale-job-error';
import { isSlotHolding } from '../../jobs/utils/job-transitions';
import { AssistantProjectsService } from '../../projects/services/assistant-projects.service';
import { FactoryProjectsService } from '../../projects/services/factory-projects.service';
import { ProjectSettingsService } from '../../settings/services/project-settings.service';
import { WorktreeService } from '../../workspace/services/worktree.service';
import { jobBranchName } from '../../workspace/utils/branch-name';
import { remoteUrlFor } from '../../workspace/utils/remote-url';
import type {
  JobStatus,
  WaitReason,
} from '../../../database/schema/shared/values';
import { AgentPipelineService } from './agent-pipeline.service';
import { BuildLoopService } from './build-loop.service';

const HOUR_MS = 3_600_000;
const DEFAULT_RETENTION_HOURS = 24;

/**
 * Polls the job table: enforces privacy, starts queued jobs within the project and machine limits,
 * dispatches waiting gates, and removes worktrees after their retention.
 */
@Injectable()
export class SchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SchedulerService.name);
  private timer?: NodeJS.Timeout;
  private ticking = false;
  private recovered = false;
  private readonly starting = new Map<string, string>();
  private readonly inFlight = new Set<Promise<void>>();

  constructor(
    @Inject(FACTORY_CONFIG) private readonly config: FactoryConfig,
    private readonly database: FactoryDatabaseService,
    private readonly assistant: AssistantProjectsService,
    private readonly projects: FactoryProjectsService,
    private readonly settings: ProjectSettingsService,
    private readonly queries: JobsQueryService,
    private readonly lifecycle: JobLifecycleService,
    private readonly worktreeStore: JobWorktreeStore,
    private readonly running: RunningWorkRegistry,
    private readonly worktrees: WorktreeService,
    private readonly jobGate: JobGateService,
    @Optional() private readonly pipeline?: AgentPipelineService,
    @Optional() private readonly buildLoop?: BuildLoopService,
  ) {}

  async onModuleInit(): Promise<void> {
    // Without sharing enabled or a database the factory makes no outbound calls and touches nothing.
    if (!this.config.externalDisclosureEnabled || !this.database.db) return;
    try {
      await this.recover();
    } catch (error) {
      this.logger.warn(
        `Recovery failed: ${error instanceof Error ? error.name : 'error'}`,
      );
    }
    this.timer = setInterval(
      () => void this.tick(),
      this.config.schedulerIntervalMs,
    );
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      await this.runTick();
    } catch (error) {
      this.logger.warn(
        `Scheduler tick failed: ${error instanceof Error ? error.name : 'error'}`,
      );
    } finally {
      this.ticking = false;
    }
  }

  async whenIdle(): Promise<void> {
    while (this.inFlight.size > 0) {
      await Promise.allSettled([...this.inFlight]);
    }
    await this.pipeline?.whenIdle();
    await this.buildLoop?.whenIdle();
    await this.jobGate.whenIdle();
  }

  private async runTick(): Promise<void> {
    await this.recover();
    let publicIds: Set<string>;
    try {
      publicIds = new Set(
        (await this.assistant.publicProjects()).map((project) => project.id),
      );
    } catch {
      return;
    }
    await this.closeUnlinked();
    const jobs = await this.enforcePrivacy(publicIds);
    await this.startQueued(jobs.filter((job) => publicIds.has(job.projectId)));
    await this.pipeline?.resumeWork(
      jobs.filter((job) => publicIds.has(job.projectId)),
    );
    await this.buildLoop?.resumeWork(
      jobs.filter((job) => publicIds.has(job.projectId)),
    );
    await this.jobGate.dispatchPending();
    await this.removeExpiredWorktrees();
  }

  /** Runs once per process; a failed attempt (for example the database was not ready) is retried on the next tick. */
  private async recover(): Promise<void> {
    if (this.recovered) return;
    await this.jobGate.recoverInterrupted();
    this.recovered = true;
  }

  /** A job whose project was unlinked has nowhere to run. */
  private async closeUnlinked(): Promise<void> {
    const linked = new Map<string, boolean>();
    for (const job of await this.queries.openJobs()) {
      if (!linked.has(job.projectId)) {
        linked.set(
          job.projectId,
          (await this.projects.linkedProject(job.projectId)) !== null,
        );
      }
      if (linked.get(job.projectId)) continue;
      await this.move(job, {
        to: 'closed',
        reasonCode: 'project_unlinked',
      });
      this.running.abort(job.id);
    }
  }

  /** Queued jobs of non-public projects wait; running ones are paused. Returns the jobs as they stand now. */
  private async enforcePrivacy(publicIds: Set<string>): Promise<JobRow[]> {
    for (const job of await this.queries.openJobs()) {
      if (publicIds.has(job.projectId)) {
        if (
          job.status === 'queued' &&
          job.waitReason === 'project_not_public'
        ) {
          await this.move(job, {
            to: 'queued',
            waitReason: 'waiting_for_slot',
            reasonCode: 'project_public_again',
          });
        }
        continue;
      }
      if (job.status === 'queued') {
        if (job.waitReason !== 'project_not_public') {
          await this.move(job, {
            to: 'queued',
            waitReason: 'project_not_public',
            reasonCode: 'project_not_public',
          });
        }
      } else if (isSlotHolding(job.status as JobStatus)) {
        await this.move(job, {
          to: 'paused',
          waitReason: 'project_not_public',
          reasonCode: 'project_not_public',
        });
        this.running.abort(job.id);
      }
    }
    return this.queries.openJobs();
  }

  private async startQueued(jobs: JobRow[]): Promise<void> {
    const queued = jobs.filter((job) => job.status === 'queued');
    if (queued.length === 0) return;
    const perProject = new Map<string, number>();
    let machine = this.starting.size;
    for (const projectId of this.starting.values()) {
      perProject.set(projectId, (perProject.get(projectId) ?? 0) + 1);
    }
    for (const job of jobs) {
      if (!isSlotHolding(job.status as JobStatus)) continue;
      machine += 1;
      perProject.set(job.projectId, (perProject.get(job.projectId) ?? 0) + 1);
    }
    const limits = new Map<
      string,
      { concurrency: number; autoStart: boolean }
    >();
    for (const job of interleaveByProject(queued)) {
      if (this.starting.has(job.id)) continue;
      if (!limits.has(job.projectId)) {
        const settings = await this.settings.effective(job.projectId);
        limits.set(job.projectId, {
          concurrency: settings.concurrency,
          autoStart: settings.autoStart,
        });
      }
      const { concurrency: projectLimit, autoStart } = limits.get(
        job.projectId,
      ) as { concurrency: number; autoStart: boolean };
      if (!autoStart && !job.runRequestedAt) {
        await this.hold(
          job,
          'waiting for Run (autoStart is off)',
          'awaiting_run',
          'awaiting_run',
        );
        continue;
      }
      const projectRunning = perProject.get(job.projectId) ?? 0;
      if (projectRunning >= projectLimit) {
        await this.hold(job, `project concurrency limit (${projectLimit})`);
      } else if (machine >= this.config.maxConcurrentJobs) {
        await this.hold(
          job,
          `machine job limit (${this.config.maxConcurrentJobs})`,
        );
      } else {
        machine += 1;
        perProject.set(job.projectId, projectRunning + 1);
        this.begin(job);
      }
    }
  }

  /** Stays queued and records which limit holds the job, once per change. */
  private async hold(
    job: JobRow,
    note: string,
    reasonCode = 'held_by_limit',
    waitReason: WaitReason = 'waiting_for_slot',
  ): Promise<void> {
    await this.move(job, {
      to: 'queued',
      waitReason,
      reasonCode,
      note,
    });
  }

  private begin(job: JobRow): void {
    this.starting.set(job.id, job.projectId);
    const run = this.start(job)
      .catch((error: unknown) =>
        this.logger.warn(
          `Job start failed job=${job.id} reason=${error instanceof Error ? error.name : 'error'}`,
        ),
      )
      .finally(() => {
        this.starting.delete(job.id);
        this.inFlight.delete(run);
      });
    this.inFlight.add(run);
  }

  private async start(job: JobRow): Promise<void> {
    if (job.worktreePath && job.branch) {
      await this.continueInWorktree(job, job.worktreePath, job.branch);
      return;
    }
    const linked = await this.projects.linkedProject(job.projectId);
    const token = linked?.host.available ? linked.host.token : undefined;
    if (!linked || !token) {
      await this.hold(job, 'GitHub host unavailable');
      return;
    }
    const { link, host } = linked;
    const settings = await this.settings.effective(job.projectId);
    const snapshot = this.pipeline
      ? {
          ...settings,
          roles: await this.pipeline.snapshotRoles(job.projectId, settings),
        }
      : settings;
    let worktreePath: string;
    let replaced: string[];
    const branch = jobBranchName(job.issueNumber, job.issueTitle);
    try {
      ({ path: worktreePath, replaced } =
        await this.worktrees.prepareJobWorktree({
          projectId: job.projectId,
          remoteUrl: remoteUrlFor(host, link.owner, link.repo),
          token,
          baseBranch: link.baseBranch,
          jobId: job.id,
          branch,
        }));
    } catch (error) {
      this.logger.warn(
        `Worktree preparation failed job=${job.id} reason=${error instanceof Error ? error.name : 'error'}`,
      );
      await this.move(job, {
        to: 'failed',
        reasonCode: 'worktree_failed',
        note: 'Worktree preparation failed',
      });
      return;
    }
    for (const path of replaced) {
      const earlierJobId = /^job-([0-9a-f-]{36})$/i.exec(basename(path))?.[1];
      if (earlierJobId) await this.worktreeStore.clear(earlierJobId);
    }
    try {
      await this.lifecycle.transition(job.id, {
        to: this.pipeline ? 'intake' : 'build',
        actor: 'system',
        reasonCode: 'started',
        note: `branch ${branch}`,
        expectedStatus: 'queued',
        patch: {
          branch,
          worktreePath,
          settingsSnapshot: snapshot,
          startedAt: new Date(),
          diskUsageBytes: await this.worktrees.diskUsage(worktreePath),
        },
      });
    } catch (error) {
      // Paused or rejected while the worktree was being prepared.
      await this.worktrees
        .removeWorktree(job.projectId, worktreePath)
        .catch(() => undefined);
      if (!isStaleJobError(error)) throw error;
      return;
    }
    this.pipeline?.launch(job.id);
  }

  /** A resumed job keeps its worktree, branch, and settings snapshot. */
  private async continueInWorktree(
    job: JobRow,
    worktreePath: string,
    branch: string,
  ): Promise<void> {
    let target: JobStatus;
    try {
      target = await this.resumeStatus(job.id);
      await this.lifecycle.transition(job.id, {
        to: target,
        actor: 'system',
        reasonCode: 'continued',
        note: `branch ${branch}`,
        expectedStatus: 'queued',
        patch: {
          diskUsageBytes: await this.worktrees
            .diskUsage(worktreePath)
            .catch(() => null),
        },
      });
    } catch (error) {
      if (!isStaleJobError(error)) throw error;
      return;
    }
    if (target !== 'build') this.pipeline?.launch(job.id);
  }

  /** Without the agents a resumed job goes straight to build; with them it continues at the step it was paused in. */
  private async resumeStatus(jobId: string): Promise<JobStatus> {
    if (!this.pipeline) return 'build';
    const before = await this.queries.statusBeforePause(jobId);
    if (before === 'spec') return 'spec';
    return before === null || before === 'intake' || before === 'queued'
      ? 'intake'
      : 'build';
  }

  private async removeExpiredWorktrees(): Promise<void> {
    for (const job of await this.queries.finishedJobsWithWorktree()) {
      const retentionMs =
        (job.settingsSnapshot?.worktreeRetentionHours ??
          DEFAULT_RETENTION_HOURS) * HOUR_MS;
      if (
        !job.worktreePath ||
        !job.finishedAt ||
        Date.now() - job.finishedAt.getTime() < retentionMs
      ) {
        continue;
      }
      try {
        await this.worktrees.removeWorktree(job.projectId, job.worktreePath);
        await this.worktreeStore.clear(job.id);
      } catch (error) {
        this.logger.warn(
          `Worktree removal failed job=${job.id} reason=${error instanceof Error ? error.name : 'error'}`,
        );
      }
    }
  }

  private async move(
    job: JobRow,
    change: {
      to: JobStatus;
      waitReason?: WaitReason;
      reasonCode: string;
      note?: string;
    },
  ): Promise<void> {
    try {
      await this.lifecycle.transition(job.id, {
        ...change,
        actor: 'system',
        expectedStatus: job.status as JobStatus,
      });
    } catch (error) {
      // A human or another tick moved the job first; the next tick re-reads it.
      if (!isStaleJobError(error)) throw error;
    }
  }
}
