import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, asc, eq } from 'drizzle-orm';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import { factoryRounds } from '../../../database/schema/factory-rounds/table';
import type {
  JobStatus,
  RoundTrigger,
  WaitReason,
} from '../../../database/schema/shared/values';
import { BudgetReachedError } from '../../agents/errors/budget-reached.error';
import { InvalidAgentOutputError } from '../../agents/errors/invalid-agent-output.error';
import { ProjectNotPublicError } from '../../agents/errors/project-not-public.error';
import { BuilderService } from '../../agents/services/builder.service';
import { FactoryDatabaseService } from '../../database/database.service';
import { JobGateService } from '../../gate/services/job-gate.service';
import { JobLifecycleService } from '../../jobs/services/job-lifecycle.service';
import { JobsQueryService } from '../../jobs/services/jobs-query.service';
import { RunningWorkRegistry } from '../../jobs/services/running-work-registry.service';
import type { JobRow, RoundRow } from '../../jobs/types/job-rows';
import { isStaleJobError } from '../../jobs/utils/is-stale-job-error';
import { ProviderRateLimitedError } from '../../models/errors/provider-rate-limited.error';
import { ProviderUnavailableError } from '../../models/errors/provider-unavailable.error';
import { ModelsService } from '../../models/services/models.service';
import {
  FactoryProjectsService,
  type LinkedFactoryProject,
} from '../../projects/services/factory-projects.service';
import { ReviewersService } from '../../review/services/reviewers.service';
import { RoutingService } from '../../review/services/routing.service';
import { RunnerUnavailableError } from '../../runner/errors/runner-unavailable.error';
import { JobBranchService } from '../../workspace/services/job-branch.service';
import { WorktreeService } from '../../workspace/services/worktree.service';
import { remoteUrlFor } from '../../workspace/utils/remote-url';
import { isTransientOutage } from '../utils/is-transient-outage';
import { PullRequestService } from './pull-request.service';

const OUTAGE_RETRY_MS = 30_000;
const MAX_OUTAGE_RETRIES = 5;

/** Drives a job through build, gate, and review rounds until the reviewers pass or a human is needed. */
@Injectable()
export class BuildLoopService {
  private readonly logger = new Logger(BuildLoopService.name);
  private readonly active = new Set<string>();
  private readonly inFlight = new Set<Promise<void>>();
  private readonly outages = new Map<
    string,
    { count: number; retryAt: number }
  >();

  constructor(
    @Inject(FACTORY_CONFIG) private readonly config: FactoryConfig,
    private readonly database: FactoryDatabaseService,
    private readonly projects: FactoryProjectsService,
    private readonly builder: BuilderService,
    private readonly reviewers: ReviewersService,
    private readonly routing: RoutingService,
    private readonly pullRequests: PullRequestService,
    private readonly worktrees: WorktreeService,
    private readonly branches: JobBranchService,
    private readonly models: ModelsService,
    private readonly lifecycle: JobLifecycleService,
    private readonly queries: JobsQueryService,
    private readonly running: RunningWorkRegistry,
    private readonly jobGate: JobGateService,
  ) {}

  /** Picks up jobs waiting in build or review: after the spec, after a gate, after a restart, or once a rate limit has passed. */
  async resumeWork(jobs: JobRow[]): Promise<void> {
    for (const job of jobs) {
      if (this.active.has(job.id)) continue;
      if (job.status !== 'build' && job.status !== 'review') continue;
      if (!job.settingsSnapshot?.roles || job.roundLimit === null) continue;
      const outage = this.outages.get(job.id);
      if (outage && outage.retryAt > Date.now()) continue;
      if (
        job.waitReason === null ||
        (job.waitReason === 'provider_rate_limited' && !this.backedOff(job))
      ) {
        this.launch(job.id);
      }
    }
  }

  launch(jobId: string): void {
    if (this.active.has(jobId)) return;
    this.active.add(jobId);
    const run = this.run(jobId)
      .catch((error: unknown) =>
        this.logger.warn(
          `Build loop failed job=${jobId} reason=${error instanceof Error ? error.name : 'error'}`,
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

  private async run(jobId: string): Promise<void> {
    const controller = this.running.register(jobId);
    let requestGate = false;
    try {
      requestGate = await this.execute(jobId, controller.signal);
      this.outages.delete(jobId);
    } catch (error) {
      await this.route(jobId, error);
    } finally {
      this.running.release(jobId, controller);
    }
    if (requestGate) await this.requestGate(jobId);
  }

  /** The gate request waits until this run has released the job, so a manual request cannot overlap a builder. */
  private async requestGate(jobId: string): Promise<void> {
    try {
      await this.jobGate.request(jobId, 'builder');
    } catch (error) {
      if (!isStaleJobError(error)) {
        this.logger.warn(
          `Gate request failed job=${jobId} reason=${error instanceof Error ? error.name : 'error'}`,
        );
        await this.route(jobId, error);
      }
    }
  }

  /** True when the job should now go to the gate. */
  private async execute(jobId: string, signal: AbortSignal): Promise<boolean> {
    const job = await this.queries.require(jobId);
    const linked = await this.projects.linkedProject(job.projectId);
    if (!linked?.host.available || !job.settingsSnapshot?.roles) return false;
    if (job.status === 'build') return this.buildStep(job, linked, signal);
    if (job.status === 'review') {
      await this.reviewStep(job, linked, signal);
    }
    return false;
  }

  private async buildStep(
    job: JobRow,
    linked: LinkedFactoryProject,
    signal: AbortSignal,
  ): Promise<boolean> {
    if (!job.worktreePath || !job.branch) return false;
    const snapshot = job.settingsSnapshot;
    const { link, host } = linked;
    const remoteUrl = remoteUrlFor(host, link.owner, link.repo);
    const db = this.database.requireDatabase();
    const rounds = await db
      .select()
      .from(factoryRounds)
      .where(eq(factoryRounds.jobId, job.id))
      .orderBy(asc(factoryRounds.roundNumber));
    const last = rounds.at(-1);
    const open =
      last && last.gateResult === null && last.finishedAt === null
        ? last
        : undefined;
    const previous = open ? rounds.at(-2) : last;
    const next = await this.nextRound(previous);

    let round: RoundRow;
    let trigger: RoundTrigger;
    let findings = next.findings;
    if (open) {
      round = open;
      trigger = open.trigger as RoundTrigger;
    } else {
      const limit = job.roundLimit ?? snapshot?.maxRounds ?? 3;
      if (rounds.length >= limit) {
        await this.stop(job, linked, 'round_limit', 'round_limit', 'system');
        return false;
      }
      trigger = next.trigger;
      await this.worktrees.refreshBase({
        projectId: job.projectId,
        remoteUrl,
        token: host.token as string,
        baseBranch: link.baseBranch,
      });
      const rebased = await this.branches.rebase(
        job.worktreePath,
        job.projectId,
        link.baseBranch,
        { name: this.config.gitAuthorName, email: this.config.gitAuthorEmail },
      );
      if (rebased === 'conflict') {
        trigger = 'conflict';
        findings =
          `${findings}\nThe branch no longer rebases cleanly onto ${link.baseBranch}; resolve the conflicts first.`.trim();
      }
      [round] = await db
        .insert(factoryRounds)
        .values({ jobId: job.id, roundNumber: rounds.length + 1, trigger })
        .returning();
    }

    if (round.builderExit === null) {
      const outcome = await this.builder.run({
        job,
        round,
        baseBranch: link.baseBranch,
        remoteUrl,
        trigger,
        findings,
        signal,
      });
      if (outcome.aborted || signal.aborted) return false;
      // Code run in the worktree shares the clone's refs; fetching puts the remote-tracking base back.
      await this.refreshBase(job, linked);
      if (outcome.exit === 'policy_violation') {
        await this.finishRound(round);
        return false;
      }
      if (
        trigger === 'conflict' &&
        !(await this.branches.isBasedOnBase(job.worktreePath, link.baseBranch))
      ) {
        await this.finishRound(round);
        return false;
      }
      if (outcome.exit === 'timeout' || outcome.exit === 'max_turns') {
        await this.finishRound(round);
        await this.stop(
          job,
          linked,
          'runtime_limit',
          `runtime_${outcome.exit}`,
          'builder',
        );
        return false;
      }
      if (outcome.exit === 'error') {
        await this.finishRound(round);
        await this.stop(
          job,
          linked,
          'provider_unavailable',
          'runtime_error',
          'builder',
        );
        return false;
      }
    }
    if (signal.aborted) return false;
    await this.pullRequests.publish(await this.queries.require(job.id), linked);
    return true;
  }

  private async reviewStep(
    job: JobRow,
    linked: LinkedFactoryProject,
    signal: AbortSignal,
  ): Promise<void> {
    const snapshot = job.settingsSnapshot;
    const rounds = await this.database
      .requireDatabase()
      .select()
      .from(factoryRounds)
      .where(eq(factoryRounds.jobId, job.id))
      .orderBy(asc(factoryRounds.roundNumber));
    const round = rounds.at(-1);
    if (!round || round.gateResult !== 'pass') return;
    await this.refreshBase(job, linked);
    const kinds = this.routing.reviewersFor({
      risk: job.risk,
      surfaces: job.surfaces,
      reviewSecurity: snapshot?.reviewSecurity ?? true,
      reviewUx: snapshot?.reviewUx ?? true,
      reviewUi: snapshot?.reviewUi ?? true,
    });
    const outcomes = await this.reviewers.review(
      job,
      round,
      kinds,
      linked.link.baseBranch,
    );
    if (signal.aborted) return;
    const changes = outcomes.filter((outcome) => outcome.verdict === 'CHANGES');
    if (changes.length > 0) {
      await this.move(job.id, 'review', {
        to: 'build',
        reasonCode: 'changes_requested',
        note: changes.map((outcome) => outcome.kind).join(', '),
      });
      return;
    }
    await this.move(job.id, 'review', {
      to: 'awaiting_merge',
      waitReason: 'awaiting_merge',
      reasonCode: 'reviews_passed',
      note: kinds.join(', '),
    });
  }

  /** What the next round starts from: the failed gate's report, the reviewers' findings, or nothing for a first or manual round. */
  private async nextRound(
    previous: RoundRow | undefined,
  ): Promise<{ trigger: RoundTrigger; findings: string }> {
    if (!previous) return { trigger: 'initial', findings: '' };
    const artifacts = await this.database
      .requireDatabase()
      .select()
      .from(factoryArtifacts)
      .where(eq(factoryArtifacts.roundId, previous.id))
      .orderBy(asc(factoryArtifacts.createdAt));
    const violation =
      previous.builderExit === 'policy_violation'
        ? 'The previous run changed things outside the job branch. The factory restored them; do not do this again.'
        : '';
    if (previous.gateResult && previous.gateResult !== 'pass') {
      const checks = artifacts.filter((artifact) => artifact.kind === 'checks');
      return {
        trigger: 'gate_failed',
        findings: [violation, ...checks.map((artifact) => artifact.body)]
          .filter(Boolean)
          .join('\n\n'),
      };
    }
    const reviews = artifacts.filter(
      (artifact) =>
        artifact.kind.startsWith('review_') && artifact.verdict === 'CHANGES',
    );
    if (reviews.length > 0) {
      return {
        trigger: 'changes',
        findings: [
          violation,
          ...reviews.map(
            (artifact) => `### ${artifact.kind}\n${artifact.body}`,
          ),
        ]
          .filter(Boolean)
          .join('\n\n'),
      };
    }
    return { trigger: 'human', findings: violation };
  }

  private refreshBase(
    job: JobRow,
    linked: LinkedFactoryProject,
  ): Promise<void> {
    const { link, host } = linked;
    return this.worktrees.refreshBase({
      projectId: job.projectId,
      remoteUrl: remoteUrlFor(host, link.owner, link.repo),
      token: host.token as string,
      baseBranch: link.baseBranch,
    });
  }

  private async finishRound(round: RoundRow): Promise<void> {
    await this.database
      .requireDatabase()
      .update(factoryRounds)
      .set({ finishedAt: new Date() })
      .where(and(eq(factoryRounds.id, round.id)));
  }

  /** Moves the job to needs_human; at the round limit the pull request is marked ready for a person. */
  private async stop(
    job: JobRow,
    linked: LinkedFactoryProject,
    waitReason: WaitReason,
    reasonCode: string,
    actor: 'system' | 'builder',
  ): Promise<void> {
    await this.move(
      job.id,
      job.status as JobStatus,
      { to: 'needs_human', waitReason, reasonCode },
      actor,
    );
    if (waitReason === 'round_limit') {
      await this.pullRequests.flagNeedsHuman(
        await this.queries.require(job.id),
        linked,
      );
    }
  }

  private async route(jobId: string, error: unknown): Promise<void> {
    const job = await this.queries.require(jobId).catch(() => null);
    if (!job || (job.status !== 'build' && job.status !== 'review')) return;
    const status = job.status as JobStatus;
    const stop = (waitReason: WaitReason, reasonCode: string) =>
      this.move(jobId, status, { to: 'needs_human', waitReason, reasonCode });
    if (error instanceof ProviderUnavailableError) {
      await stop('provider_unavailable', 'provider_unavailable');
    } else if (error instanceof RunnerUnavailableError) {
      await stop('runner_unavailable', 'runner_unavailable');
    } else if (error instanceof BudgetReachedError) {
      await stop('budget_reached', 'budget_reached');
    } else if (error instanceof InvalidAgentOutputError) {
      await stop('provider_unavailable', 'invalid_agent_output');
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
    } else if (isTransientOutage(error) && this.noteOutage(jobId)) {
      this.logger.warn(`Build step waiting for a service job=${jobId}`);
    } else {
      this.logger.warn(
        `Build step failed job=${jobId} reason=${error instanceof Error ? error.name : 'error'}`,
      );
      await this.move(jobId, status, {
        to: 'failed',
        reasonCode: 'build_failed',
        note: error instanceof Error ? error.name : 'build_failed',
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

  private backedOff(job: JobRow): boolean {
    const role = job.status === 'review' ? 'reviewer_code' : 'builder';
    const connectionId = job.settingsSnapshot?.roles?.[role].connectionId;
    return connectionId ? this.models.isBackedOff(connectionId) : false;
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
    actor: 'system' | 'builder' = 'system',
  ): Promise<void> {
    try {
      await this.lifecycle.transition(jobId, {
        ...change,
        actor,
        expectedStatus,
      });
    } catch (error) {
      // A human paused, rejected, or closed the job meanwhile; that move stands.
      if (!isStaleJobError(error)) throw error;
    }
  }
}
