import { Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import type {
  AgentRole,
  ReviewKind,
  ReviewVerdict,
} from '../../../database/schema/shared/values';
import { BudgetReachedError } from '../../agents/errors/budget-reached.error';
import { InvalidAgentOutputError } from '../../agents/errors/invalid-agent-output.error';
import { PROMPT_VERSIONS } from '../../agents/constants/prompt-versions';
import { FactoryAgentsService } from '../../agents/services/factory-agents.service';
import { JobMemoryService } from '../../agents/services/job-memory.service';
import { extractJson } from '../../agents/utils/extract-json';
import { quoteUntrusted } from '../../agents/utils/quote-untrusted';
import { FactoryDatabaseService } from '../../database/database.service';
import type { JobRow, RoundRow } from '../../jobs/types/job-rows';
import { ProviderUnavailableError } from '../../models/errors/provider-unavailable.error';
import { ModelsService } from '../../models/services/models.service';
import { JobBranchService } from '../../workspace/services/job-branch.service';
import { reviewerPrompt } from '../constants/reviewer-prompts';
import { renderReview, reviewSchema } from '../types/review-result';

const MAX_DIFF_BYTES = 200_000;

export interface ReviewOutcome {
  kind: ReviewKind;
  verdict: ReviewVerdict;
}

/** Runs the routed reviewers on a change that passed the gate; each answer is validated and stored as that reviewer's artifact. */
@Injectable()
export class ReviewersService {
  constructor(
    private readonly database: FactoryDatabaseService,
    private readonly models: ModelsService,
    private readonly agents: FactoryAgentsService,
    private readonly memory: JobMemoryService,
    private readonly branches: JobBranchService,
  ) {}

  async review(
    job: JobRow,
    round: RoundRow,
    kinds: ReviewKind[],
    baseBranch: string,
  ): Promise<ReviewOutcome[]> {
    const snapshot = job.settingsSnapshot;
    if (!snapshot?.roles || !job.worktreePath)
      throw new ProviderUnavailableError();
    const budgetUsd = snapshot.budgetUsd ?? null;
    if (
      budgetUsd !== null &&
      (await this.models.jobCost(job.id)) >= budgetUsd
    ) {
      throw new BudgetReachedError();
    }
    const existing = await this.storedVerdicts(round.id);
    const pending = kinds.filter((kind) => !existing.has(kind));
    const stored = kinds.flatMap((kind) => {
      const verdict = existing.get(kind);
      return verdict ? [{ kind, verdict }] : [];
    });
    if (pending.length === 0) return stored;
    const spec = await this.latestSpec(job.id);
    const diff = await this.branches.reviewDiff(
      job.worktreePath,
      baseBranch,
      MAX_DIFF_BYTES,
    );
    if (diff.truncated) {
      // A verdict on part of the change would let the rest through unreviewed.
      const outcomes: ReviewOutcome[] = [];
      for (const kind of pending) {
        await this.database
          .requireDatabase()
          .insert(factoryArtifacts)
          .values({
            jobId: job.id,
            roundId: round.id,
            kind: `review_${kind}`,
            verdict: 'CHANGES',
            body: `## CHANGES\n\nThe change is larger than the ${MAX_DIFF_BYTES} bytes a reviewer can read, so it was not reviewed. Reduce the change to what the spec needs.\n`,
          });
        outcomes.push({ kind, verdict: 'CHANGES' });
      }
      return [...stored, ...outcomes];
    }
    const evidence = await this.agents.retrieveEvidence(
      job.projectId,
      `${job.issueTitle}\n${(round.changedPaths ?? []).join('\n')}`,
    );
    const memory = await this.memory.forPaths(
      job.projectId,
      job.id,
      round.changedPaths ?? [],
    );
    const quoted = quoteUntrusted([
      { label: 'SPEC', content: spec?.body ?? '' },
      {
        label: 'DIFF',
        content: diff.text,
      },
      ...evidence.results.map((item, index) => ({
        label: `EVIDENCE ${index + 1}`,
        content: `path: ${item.relativePath}\nlocation: ${item.location}\n---\n${item.content}`,
      })),
      ...memory,
    ]);

    const fresh = await Promise.all(
      pending.map((kind) => this.reviewOne(job, round, kind, quoted)),
    );
    return [...stored, ...fresh];
  }

  private async storedVerdicts(
    roundId: string,
  ): Promise<Map<ReviewKind, ReviewVerdict>> {
    const rows = await this.database
      .requireDatabase()
      .select()
      .from(factoryArtifacts)
      .where(eq(factoryArtifacts.roundId, roundId));
    const verdicts = new Map<ReviewKind, ReviewVerdict>();
    for (const row of rows) {
      if (!row.kind.startsWith('review_') || !row.verdict) continue;
      verdicts.set(
        row.kind.slice('review_'.length) as ReviewKind,
        row.verdict as ReviewVerdict,
      );
    }
    return verdicts;
  }

  private async reviewOne(
    job: JobRow,
    round: RoundRow,
    kind: ReviewKind,
    quoted: string,
  ): Promise<ReviewOutcome> {
    const role = `reviewer_${kind}` as AgentRole;
    const snapshot = job.settingsSnapshot?.roles?.[role];
    if (!snapshot?.connectionId || !snapshot.model) {
      throw new ProviderUnavailableError();
    }
    const completion = await this.models.complete({
      projectId: job.projectId,
      jobId: job.id,
      round: round.roundNumber,
      role,
      connectionId: snapshot.connectionId,
      model: snapshot.model,
      promptVersion: PROMPT_VERSIONS[role],
      messages: [
        { role: 'system', content: reviewerPrompt(kind) },
        { role: 'user', content: quoted },
      ],
      options: { temperature: 0, maxTokens: 2500 },
    });
    const parsed = reviewSchema.safeParse(extractJson(completion.text));
    if (!parsed.success) throw new InvalidAgentOutputError(role);
    await this.database
      .requireDatabase()
      .insert(factoryArtifacts)
      .values({
        jobId: job.id,
        roundId: round.id,
        kind: `review_${kind}`,
        verdict: parsed.data.verdict,
        body: renderReview(parsed.data),
      });
    return { kind, verdict: parsed.data.verdict };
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
}
