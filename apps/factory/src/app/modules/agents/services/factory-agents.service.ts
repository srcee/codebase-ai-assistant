import { Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import { z } from 'zod';
import type {
  RetrieveResponse,
  RetrievedEvidence,
} from '@codebase-ai/contracts';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import { FactoryDatabaseService } from '../../database/database.service';
import { FactoryEgressError } from '../../egress/errors/factory-egress.error';
import { FactoryEgressHttpClient } from '../../egress/services/factory-egress-http-client.service';
import { JobLifecycleService } from '../../jobs/services/job-lifecycle.service';
import type { JobRow } from '../../jobs/types/job-rows';
import { ModelsService } from '../../models/services/models.service';
import { INTAKE_SYSTEM_PROMPT } from '../constants/intake-prompt';
import { SPEC_SYSTEM_PROMPT } from '../constants/spec-prompt';
import { BudgetReachedError } from '../errors/budget-reached.error';
import { InvalidAgentOutputError } from '../errors/invalid-agent-output.error';
import { ProjectNotPublicError } from '../errors/project-not-public.error';
import type { AgentRunContext, IssueText } from '../types/agent-run';
import { extractJson } from '../utils/extract-json';
import { quoteUntrusted } from '../utils/quote-untrusted';

const EVIDENCE_LIMIT = 8;
const MAX_QUERY_LENGTH = 2000;

const intakeSchema = z
  .object({
    verdict: z.enum(['ACCEPT', 'NEEDS_INFO', 'REJECT']),
    summary: z.string().min(1).max(4000),
    risk: z.enum(['low', 'medium', 'high']),
    surfaces: z.array(z.enum(['ui', 'security', 'data', 'api'])).max(4),
    question: z.string().min(1).max(2000).optional(),
    reason: z.string().max(4000).optional(),
  })
  .refine((intake) => intake.verdict !== 'NEEDS_INFO' || intake.question, {
    path: ['question'],
    message: 'NEEDS_INFO needs a question',
  });

export type IntakeResult = z.infer<typeof intakeSchema>;

const specSchema = z.object({
  goal: z.string(),
  scope: z.string(),
  acceptanceCriteria: z.array(z.string()).min(1),
  filesLikelyTouched: z.array(z.string()),
  testPlan: z.string(),
  outOfScope: z.string(),
});

export type SpecResult = z.infer<typeof specSchema>;

export interface Evidence {
  results: RetrievedEvidence[];
  /** Paths only; the content never leaves the prompt. */
  paths: string[];
}

const singleLine = (value: string): string => value.replace(/\s+/g, ' ').trim();

@Injectable()
export class FactoryAgentsService {
  constructor(
    private readonly database: FactoryDatabaseService,
    private readonly models: ModelsService,
    private readonly egress: FactoryEgressHttpClient,
    private readonly lifecycle: JobLifecycleService,
  ) {}

  async retrieveEvidence(projectId: string, query: string): Promise<Evidence> {
    let response: RetrieveResponse;
    try {
      response = await this.egress.postAssistantJson<RetrieveResponse>(
        '/retrieve',
        {
          projectId,
          query: query.slice(0, MAX_QUERY_LENGTH),
          limit: EVIDENCE_LIMIT,
        },
      );
    } catch (error) {
      if (error instanceof FactoryEgressError && error.status === 403) {
        throw new ProjectNotPublicError();
      }
      throw error;
    }
    const results = response.results ?? [];
    return {
      results,
      paths: [...new Set(results.map((item) => item.relativePath))],
    };
  }

  /** The newest intake result stored for the job, used to continue at the spec step after a restart or pause. */
  async latestIntake(jobId: string): Promise<IntakeResult | null> {
    const [row] = await this.database
      .requireDatabase()
      .select()
      .from(factoryArtifacts)
      .where(
        and(
          eq(factoryArtifacts.jobId, jobId),
          eq(factoryArtifacts.kind, 'intake'),
        ),
      )
      .orderBy(desc(factoryArtifacts.createdAt))
      .limit(1);
    if (!row) return null;
    const parsed = intakeSchema.safeParse(extractJson(row.body));
    return parsed.success ? parsed.data : null;
  }

  async runIntake(
    job: JobRow,
    issue: IssueText,
    context: AgentRunContext,
  ): Promise<IntakeResult> {
    await this.assertWithinBudget(job.id, context.budgetUsd);
    const quoted = quoteUntrusted([
      { label: 'ISSUE TITLE', content: issue.title },
      { label: 'ISSUE BODY', content: issue.body },
      ...issue.comments.map((comment, index) => ({
        label: `ISSUE COMMENT ${index + 1}`,
        content: `author: ${singleLine(comment.author)}\n${comment.body}`,
      })),
    ]);
    const result = await this.models.complete({
      projectId: job.projectId,
      jobId: job.id,
      role: 'intake',
      ...context.role,
      messages: [
        { role: 'system', content: INTAKE_SYSTEM_PROMPT },
        { role: 'user', content: quoted },
      ],
      options: { temperature: 0, maxTokens: 1200 },
    });
    const parsed = intakeSchema.safeParse(extractJson(result.text));
    if (!parsed.success) throw new InvalidAgentOutputError('intake');
    const intake = parsed.data;
    await this.database
      .requireDatabase()
      .insert(factoryArtifacts)
      .values({
        jobId: job.id,
        kind: 'intake',
        verdict: intake.verdict,
        body: JSON.stringify(intake),
      });
    const next = {
      ACCEPT: { to: 'spec', reasonCode: 'intake_accept' },
      NEEDS_INFO: { to: 'needs_info', reasonCode: 'intake_needs_info' },
      REJECT: { to: 'rejected', reasonCode: 'intake_reject' },
    } as const;
    await this.lifecycle.transition(job.id, {
      ...next[intake.verdict],
      actor: 'intake',
      waitReason:
        intake.verdict === 'NEEDS_INFO' ? 'awaiting_author' : undefined,
      expectedStatus: 'intake',
      patch: { risk: intake.risk, surfaces: intake.surfaces },
    });
    return intake;
  }

  async runSpec(
    job: JobRow,
    issue: Pick<IssueText, 'title'>,
    intake: IntakeResult,
    context: AgentRunContext,
  ): Promise<SpecResult> {
    await this.assertWithinBudget(job.id, context.budgetUsd);
    const evidence = await this.retrieveEvidence(
      job.projectId,
      `${issue.title}\n${intake.summary}`,
    );
    const quoted = quoteUntrusted([
      { label: 'ISSUE TITLE', content: issue.title },
      { label: 'RESCOPED ISSUE', content: intake.summary },
      ...evidence.results.map((item, index) => ({
        label: `EVIDENCE ${index + 1}`,
        content: `path: ${singleLine(item.relativePath)}\nlocation: ${singleLine(item.location)}\n---\n${item.content}`,
      })),
    ]);
    const result = await this.models.complete({
      projectId: job.projectId,
      jobId: job.id,
      role: 'spec_writer',
      ...context.role,
      messages: [
        { role: 'system', content: SPEC_SYSTEM_PROMPT },
        { role: 'user', content: quoted },
      ],
      options: { temperature: 0.1, maxTokens: 3000 },
    });
    const parsed = specSchema.safeParse(extractJson(result.text));
    if (!parsed.success) throw new InvalidAgentOutputError('spec_writer');
    const spec = parsed.data;
    await this.database
      .requireDatabase()
      .insert(factoryArtifacts)
      .values({
        jobId: job.id,
        kind: 'spec',
        verdict: null,
        body: specMarkdown(spec),
        evidencePaths: evidence.paths,
        filesLikelyTouched: spec.filesLikelyTouched,
      });
    await this.lifecycle.transition(job.id, {
      to: 'build',
      actor: 'spec_writer',
      reasonCode: 'spec_written',
      expectedStatus: 'spec',
      patch: { roundLimit: job.settingsSnapshot?.maxRounds ?? 3 },
    });
    return spec;
  }

  private async assertWithinBudget(
    jobId: string,
    budgetUsd: number | null,
  ): Promise<void> {
    if (budgetUsd != null && (await this.models.jobCost(jobId)) >= budgetUsd) {
      throw new BudgetReachedError();
    }
  }
}

function specMarkdown(spec: SpecResult): string {
  const list = (items: string[]) => items.map((item) => `- ${item}`).join('\n');
  return `# Spec\n\n## Goal\n${spec.goal}\n\n## Scope\n${spec.scope}\n\n## Acceptance criteria\n${list(spec.acceptanceCriteria)}\n\n## Files likely touched\n${list(spec.filesLikelyTouched)}\n\n## Test plan\n${spec.testPlan}\n\n## Out of scope\n${spec.outOfScope}\n`;
}
