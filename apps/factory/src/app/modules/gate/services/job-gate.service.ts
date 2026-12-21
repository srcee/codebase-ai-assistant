import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import { factoryRounds } from '../../../database/schema/factory-rounds/table';
import type { JobActor } from '../../../database/schema/shared/values';
import { FactoryDatabaseService } from '../../database/database.service';
import { IllegalJobTransitionError } from '../../jobs/errors/illegal-job-transition.error';
import { JobStateConflictError } from '../../jobs/errors/job-state-conflict.error';
import { interleaveByProject } from '../../jobs/utils/interleave-by-project';
import { JobLifecycleService } from '../../jobs/services/job-lifecycle.service';
import { JobsQueryService } from '../../jobs/services/jobs-query.service';
import { RunningWorkRegistry } from '../../jobs/services/running-work-registry.service';
import type { JobResponse } from '../../jobs/types/job-responses';
import type { JobRow, RoundRow } from '../../jobs/types/job-rows';
import { FactoryProjectsService } from '../../projects/services/factory-projects.service';
import { WorktreeService } from '../../workspace/services/worktree.service';
import { GateNotConfiguredError } from '../errors/gate-not-configured.error';
import { type GateOutcome, emptyOutcome } from '../types/gate-outcome';
import { matchProtectedPaths } from '../utils/glob';
import { renderChecksReport } from '../utils/render-checks-report';
import { GateSlotService } from './gate-slot.service';
import { GateService } from './gate.service';

/** Runs the gate for jobs: requests wait for a gate slot, dispatch starts them, and each run is recorded as a round. */
@Injectable()
export class JobGateService {
  private readonly logger = new Logger(JobGateService.name);
  private readonly inFlight = new Set<Promise<void>>();

  constructor(
    @Inject(FACTORY_CONFIG) private readonly config: FactoryConfig,
    private readonly database: FactoryDatabaseService,
    private readonly projects: FactoryProjectsService,
    private readonly queries: JobsQueryService,
    private readonly lifecycle: JobLifecycleService,
    private readonly running: RunningWorkRegistry,
    private readonly slots: GateSlotService,
    private readonly gate: GateService,
    private readonly worktrees: WorktreeService,
  ) {}

  async request(
    jobId: string,
    actor: JobActor = 'human',
  ): Promise<JobResponse> {
    const job = await this.queries.require(jobId);
    await this.projects.requirePublic(job.projectId);
    if (job.status !== 'build' || this.running.has(jobId)) {
      throw new JobStateConflictError();
    }
    if (!job.settingsSnapshot?.checksCommand.trim()) {
      throw new GateNotConfiguredError();
    }
    await this.lifecycle.transition(jobId, {
      to: 'gate',
      waitReason: 'waiting_for_gate_slot',
      actor,
      reasonCode: 'gate_requested',
      expectedStatus: 'build',
    });
    await this.dispatchPending();
    return this.queries.respond(await this.queries.require(jobId));
  }

  /** Starts waiting gates while slots are free, oldest first and fair across projects. */
  async dispatchPending(): Promise<void> {
    const waiting = (await this.queries.openJobs()).filter(
      (job) =>
        job.status === 'gate' && job.waitReason === 'waiting_for_gate_slot',
    );
    for (const job of interleaveByProject(waiting)) {
      const slot = this.slots.tryAcquire();
      if (slot === null) return;
      let claimed: JobRow;
      try {
        claimed = await this.lifecycle.transition(job.id, {
          to: 'gate',
          waitReason: null,
          actor: 'system',
          reasonCode: 'gate_started',
          note: `gate slot ${slot}`,
          expectedStatus: 'gate',
          expectedWaitReason: 'waiting_for_gate_slot',
        });
      } catch (error) {
        this.slots.release(slot);
        if (
          error instanceof JobStateConflictError ||
          error instanceof IllegalJobTransitionError
        ) {
          continue;
        }
        throw error;
      }
      const run = this.execute(claimed, slot)
        .catch((error: unknown) =>
          this.logger.warn(
            `Gate run failed job=${claimed.id} reason=${error instanceof Error ? error.name : 'error'}`,
          ),
        )
        .finally(() => this.inFlight.delete(run));
      this.inFlight.add(run);
    }
  }

  /** After a restart, a gate that was running is closed as an error and the job returns to build. */
  async recoverInterrupted(): Promise<void> {
    const interrupted = (await this.queries.openJobs()).filter(
      (job) => job.status === 'gate' && job.waitReason === null,
    );
    const db = this.database.requireDatabase();
    for (const job of interrupted) {
      const openRounds = await db
        .select()
        .from(factoryRounds)
        .where(
          and(
            eq(factoryRounds.jobId, job.id),
            isNull(factoryRounds.gateResult),
          ),
        );
      for (const round of openRounds) {
        await db
          .update(factoryRounds)
          .set({ gateResult: 'error', finishedAt: new Date() })
          .where(eq(factoryRounds.id, round.id));
        await db.insert(factoryArtifacts).values({
          jobId: job.id,
          roundId: round.id,
          kind: 'checks',
          verdict: 'error',
          body: '## Checks: Error\n\nThe factory restarted while the checks were running, so the run was abandoned. Run the gate again.\n',
        });
      }
      await this.settle(job.id, 'gate_interrupted', 'factory restarted');
    }
  }

  async whenIdle(): Promise<void> {
    while (this.inFlight.size > 0) {
      await Promise.allSettled([...this.inFlight]);
    }
  }

  private async execute(claimed: JobRow, slot: number): Promise<void> {
    const controller = this.running.register(claimed.id);
    let round: RoundRow | undefined;
    let outcome: GateOutcome = emptyOutcome('error', 'error');
    let baseBranch = '';
    try {
      const current = await this.queries.require(claimed.id);
      // A pause or rejection can land between the claim and this point.
      if (current.status !== 'gate' || current.waitReason !== null) return;
      const linked = await this.projects.linkedProject(current.projectId);
      baseBranch = linked?.link.baseBranch ?? '';
      round = await this.openRound(current.id);
      outcome = await this.runChecks(current, baseBranch, slot, controller);
    } catch (error) {
      this.logger.warn(
        `Gate failed job=${claimed.id} reason=${error instanceof Error ? error.name : 'error'}`,
      );
    } finally {
      this.running.release(claimed.id, controller);
      this.slots.release(slot);
    }
    if (!round) {
      await this.settle(claimed.id, 'gate_error', 'the gate could not start');
      return;
    }
    try {
      await this.finish(claimed.id, round, outcome, baseBranch, slot);
    } catch (error) {
      // Without this the job would stay in gate until the next restart.
      await this.settle(
        claimed.id,
        'gate_error',
        'the result could not be stored',
      );
      throw error;
    }
  }

  private async runChecks(
    job: JobRow,
    baseBranch: string,
    slot: number,
    controller: AbortController,
  ): Promise<GateOutcome> {
    const snapshot = job.settingsSnapshot;
    if (!snapshot || !job.worktreePath || !baseBranch) {
      return emptyOutcome('error', 'error');
    }
    const changed = await this.worktrees.changedPaths(
      job.worktreePath,
      baseBranch,
    );
    const protectedPaths = matchProtectedPaths(
      changed,
      snapshot.protectedPaths,
    );
    if (protectedPaths.length > 0) {
      return emptyOutcome('fail', 'protected_paths', { protectedPaths });
    }
    return this.gate.run({
      worktreePath: job.worktreePath,
      command: snapshot.checksCommand,
      timeoutSeconds: snapshot.checkTimeoutSeconds,
      declaredEnvironment: snapshot.checkEnvironment,
      slot,
      signal: controller.signal,
    });
  }

  private async openRound(jobId: string): Promise<RoundRow> {
    const db = this.database.requireDatabase();
    // The builder opens the round of a build loop; a gate requested by hand opens its own.
    const [open] = await db
      .select()
      .from(factoryRounds)
      .where(
        and(
          eq(factoryRounds.jobId, jobId),
          isNull(factoryRounds.gateResult),
          isNull(factoryRounds.finishedAt),
          isNotNull(factoryRounds.builderExit),
        ),
      )
      .orderBy(desc(factoryRounds.roundNumber))
      .limit(1);
    if (open) return open;
    const [{ next }] = await db
      .select({
        next: sql<number>`coalesce(max(${factoryRounds.roundNumber}), 0) + 1`,
      })
      .from(factoryRounds)
      .where(eq(factoryRounds.jobId, jobId));
    const [round] = await db
      .insert(factoryRounds)
      .values({ jobId, roundNumber: next })
      .returning();
    return round;
  }

  private async finish(
    jobId: string,
    round: RoundRow,
    outcome: GateOutcome,
    baseBranch: string,
    slot: number,
  ): Promise<void> {
    const db = this.database.requireDatabase();
    const job = await this.queries.require(jobId);
    await db
      .update(factoryRounds)
      .set({ gateResult: outcome.result, finishedAt: new Date() })
      .where(eq(factoryRounds.id, round.id));
    await db.insert(factoryArtifacts).values({
      jobId,
      roundId: round.id,
      kind: 'checks',
      verdict: outcome.result,
      body: renderChecksReport(outcome, {
        command: job.settingsSnapshot?.checksCommand ?? '',
        baseBranch,
        slot,
        outputLimitBytes: this.config.gateOutputLimitBytes,
      }),
    });
    const diskUsageBytes = job.worktreePath
      ? await this.worktrees.diskUsage(job.worktreePath).catch(() => null)
      : null;
    // A passing gate in a build loop goes on to the reviewers; otherwise the job returns to build.
    const next =
      outcome.result === 'pass' && job.roundLimit !== null ? 'review' : 'build';
    await this.settle(
      jobId,
      `gate_${outcome.result}`,
      `${outcome.reason}, exit ${outcome.exitCode ?? 'none'}, ${outcome.durationMs} ms`,
      diskUsageBytes,
      next,
    );
  }

  /** Moves the job on; if a human paused or rejected it meanwhile, that move stands. */
  private async settle(
    jobId: string,
    reasonCode: string,
    note: string,
    diskUsageBytes?: number | null,
    to: 'build' | 'review' = 'build',
  ): Promise<void> {
    try {
      await this.lifecycle.transition(jobId, {
        to,
        actor: 'system',
        reasonCode,
        note,
        expectedStatus: 'gate',
        expectedWaitReason: null,
        patch: diskUsageBytes == null ? undefined : { diskUsageBytes },
      });
    } catch (error) {
      if (
        !(error instanceof JobStateConflictError) &&
        !(error instanceof IllegalJobTransitionError)
      ) {
        throw error;
      }
    }
  }
}
