import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import { factoryRounds } from '../../../database/schema/factory-rounds/table';
import type {
  BuilderExit,
  RoundTrigger,
} from '../../../database/schema/shared/values';
import { FactoryDatabaseService } from '../../database/database.service';
import type { JobRow, RoundRow } from '../../jobs/types/job-rows';
import { ProviderRateLimitedError } from '../../models/errors/provider-rate-limited.error';
import { ProviderUnavailableError } from '../../models/errors/provider-unavailable.error';
import { ModelsService } from '../../models/services/models.service';
import { JobBranchService } from '../../workspace/services/job-branch.service';
import {
  type IntegrityViolation,
  RepoIntegrityService,
} from '../../workspace/services/repo-integrity.service';
import { WorktreeService } from '../../workspace/services/worktree.service';
import { resolveBuilderRuntime } from '../constants/agent-runtimes';
import { BUILDER_INSTRUCTIONS } from '../constants/builder-prompt';
import { PROMPT_VERSIONS } from '../constants/prompt-versions';
import { BudgetReachedError } from '../errors/budget-reached.error';
import {
  AGENT_RUNTIMES_TOKEN,
  type AgentRuntimeRegistry,
  type RuntimeRunResult,
} from '../types/agent-runtime';
import { quoteUntrusted } from '../utils/quote-untrusted';
import { JobMemoryService } from './job-memory.service';
import { RetrievalTokensService } from './retrieval-tokens.service';
import { RuntimeHomeService } from './runtime-home.service';

const RATE_LIMIT_BACKOFF_MS = 60_000;
const TOKEN_GRACE_SECONDS = 300;

export interface BuilderRunInput {
  job: JobRow;
  round: RoundRow;
  baseBranch: string;
  remoteUrl: string;
  trigger: RoundTrigger;
  /** What the last round found, as text from checks and reviewers. */
  findings: string;
  signal: AbortSignal;
}

export interface BuilderOutcome {
  exit: BuilderExit;
  aborted: boolean;
  violations: IntegrityViolation[];
}

/** One builder run: a coding agent works in the job's worktree through the runner, and the factory commits and records the result. */
@Injectable()
export class BuilderService {
  constructor(
    @Inject(FACTORY_CONFIG) private readonly config: FactoryConfig,
    private readonly database: FactoryDatabaseService,
    private readonly models: ModelsService,
    @Inject(AGENT_RUNTIMES_TOKEN)
    private readonly runtimes: AgentRuntimeRegistry,
    private readonly homes: RuntimeHomeService,
    private readonly tokens: RetrievalTokensService,
    private readonly memory: JobMemoryService,
    private readonly branches: JobBranchService,
    private readonly integrity: RepoIntegrityService,
    private readonly worktrees: WorktreeService,
  ) {}

  async run(input: BuilderRunInput): Promise<BuilderOutcome> {
    const { job, round } = input;
    const snapshot = job.settingsSnapshot;
    const role = snapshot?.roles?.builder;
    if (
      !snapshot ||
      !role?.connectionId ||
      !role.model ||
      !job.worktreePath ||
      !job.branch
    ) {
      throw new ProviderUnavailableError();
    }
    const connection = this.models.connection(role.connectionId);
    const runtime = resolveBuilderRuntime(
      connection.protocol,
      snapshot.builderRuntime,
    );
    if (!runtime) throw new ProviderUnavailableError();
    const budgetUsd = snapshot.budgetUsd ?? null;
    const spent = await this.models.jobCost(job.id);
    if (budgetUsd !== null && spent >= budgetUsd)
      throw new BudgetReachedError();

    const spec = await this.latestSpec(job.id);
    const memory = await this.memory.forPaths(
      job.projectId,
      job.id,
      spec?.filesLikelyTouched ?? [],
    );
    const instructions = this.compose(input, spec?.body ?? '', memory);
    const timeoutSeconds = snapshot.runtimeTimeoutSeconds ?? 1800;
    const worktreePath = job.worktreePath;
    const before = await this.integrity.snapshot(worktreePath, input.remoteUrl);
    const home = await this.homes.create(job.id, round.roundNumber);
    const minted = await this.tokens.mint(
      job.id,
      job.projectId,
      timeoutSeconds + TOKEN_GRACE_SECONDS,
    );
    let run: RuntimeRunResult;
    try {
      const mcp = minted
        ? await this.homes.mcpServer(home, minted.token)
        : null;
      run = await this.models.withConnectionPermit(connection.id, (permitted) =>
        this.runtimes[runtime].run({
          worktreePath,
          homeDir: home,
          instructions,
          connection: permitted,
          model: role.model as string,
          limits: {
            timeoutMs: timeoutSeconds * 1000,
            maxTurns: snapshot.runtimeMaxTurns ?? 60,
            outputLimitBytes: this.config.runtimeOutputLimitBytes,
            budgetUsd:
              budgetUsd === null ? null : Math.max(0, budgetUsd - spent),
          },
          mcp,
          signal: input.signal,
        }),
      );
    } finally {
      if (minted) await this.tokens.revoke(job.id, minted.id);
      await this.homes.remove(home);
    }

    await this.models.recordRuntimeRun({
      projectId: job.projectId,
      jobId: job.id,
      round: round.roundNumber,
      role: 'builder',
      connectionId: connection.id,
      model: role.model,
      promptVersion: PROMPT_VERSIONS.builder,
      runtime,
      usage: run.usage,
      durationMs: run.durationMs,
      failed: run.exitReason !== 'completed' && run.exitReason !== 'max_turns',
      inputBytes: Buffer.byteLength(instructions),
      outputBytes: run.outputBytes,
    });
    if (run.rateLimited) {
      this.models.backOff(connection.id, RATE_LIMIT_BACKOFF_MS);
      throw new ProviderRateLimitedError(RATE_LIMIT_BACKOFF_MS);
    }
    if (run.aborted) return { exit: 'error', aborted: true, violations: [] };

    const violations = await this.integrity.verify(
      before,
      worktreePath,
      input.remoteUrl,
      job.branch,
      { branchMayBeRewritten: input.trigger === 'conflict' },
    );
    const exit: BuilderExit =
      violations.length > 0 ? 'policy_violation' : run.exitReason;
    if (violations.length === 0) {
      await this.branches.commitAll(
        worktreePath,
        `factory: round ${round.roundNumber} for issue #${job.issueNumber}`,
        { name: this.config.gitAuthorName, email: this.config.gitAuthorEmail },
      );
    }
    await this.record(input, run, exit, violations);
    return { exit, aborted: false, violations };
  }

  private async record(
    input: BuilderRunInput,
    run: RuntimeRunResult,
    exit: BuilderExit,
    violations: IntegrityViolation[],
  ): Promise<void> {
    const { job, round } = input;
    const worktreePath = job.worktreePath as string;
    const [headSha, changedPaths, diffStats] = await Promise.all([
      this.branches.headSha(worktreePath),
      this.worktrees.changedPaths(worktreePath, input.baseBranch),
      this.branches.diffStats(worktreePath, input.baseBranch),
    ]);
    const db = this.database.requireDatabase();
    await db
      .update(factoryRounds)
      .set({ builderExit: exit, headSha, changedPaths, diffStats })
      .where(eq(factoryRounds.id, round.id));
    await db.insert(factoryArtifacts).values({
      jobId: job.id,
      roundId: round.id,
      kind: 'build_notes',
      verdict: null,
      body: buildNotes(exit, violations, run.summary),
    });
  }

  private async latestSpec(jobId: string) {
    const [row] = await this.database
      .requireDatabase()
      .select()
      .from(factoryArtifacts)
      .where(
        and(
          eq(factoryArtifacts.jobId, jobId),
          eq(factoryArtifacts.kind, 'spec'),
        ),
      )
      .orderBy(desc(factoryArtifacts.createdAt))
      .limit(1);
    return row ?? null;
  }

  private compose(
    input: BuilderRunInput,
    spec: string,
    memory: Array<{ label: string; content: string }>,
  ): string {
    const conflict =
      input.trigger === 'conflict'
        ? `\nThe branch no longer rebases cleanly onto the base branch. Run \`git rebase refs/remotes/origin/${input.baseBranch}\`, resolve the conflicts, and finish the rebase before anything else.`
        : '';
    const quoted = quoteUntrusted([
      { label: 'SPEC', content: spec },
      ...(input.findings
        ? [{ label: 'FINDINGS FROM THE LAST ROUND', content: input.findings }]
        : []),
      ...memory,
    ]);
    return `${BUILDER_INSTRUCTIONS}${conflict}\n\n${quoted}\n`;
  }
}

function buildNotes(
  exit: BuilderExit,
  violations: IntegrityViolation[],
  summary: string,
): string {
  const lines = [`## Builder run: ${exit}`];
  if (violations.length > 0) {
    lines.push(
      '',
      `The run changed things outside the job branch (${violations.join(', ')}). The factory restored the refs and the repository config; its work was not committed.`,
    );
  }
  lines.push('', summary.trim() || '_The runtime reported no summary._');
  return `${lines.join('\n')}\n`;
}
