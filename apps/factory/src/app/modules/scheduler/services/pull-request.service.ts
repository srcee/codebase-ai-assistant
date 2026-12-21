import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { factoryArtifacts } from '../../../database/schema/factory-artifacts/table';
import { FactoryDatabaseService } from '../../database/database.service';
import { JobLifecycleService } from '../../jobs/services/job-lifecycle.service';
import type { JobRow } from '../../jobs/types/job-rows';
import type { LinkedFactoryProject } from '../../projects/services/factory-projects.service';
import { GitHubClient } from '../../projects/types/github-client';
import { JobBranchService } from '../../workspace/services/job-branch.service';
import { remoteUrlFor } from '../../workspace/utils/remote-url';

const NEEDS_HUMAN_LABEL = 'factory:needs-human';
const MAX_SPEC_CHARS = 2500;

/** Pushes the job branch and keeps its pull request: a draft at first, ready and labeled when a human is needed. */
@Injectable()
export class PullRequestService {
  private readonly logger = new Logger(PullRequestService.name);

  constructor(
    @Inject(FACTORY_CONFIG) private readonly config: FactoryConfig,
    private readonly database: FactoryDatabaseService,
    private readonly github: GitHubClient,
    private readonly branches: JobBranchService,
    private readonly lifecycle: JobLifecycleService,
  ) {}

  /** Pushes the branch and opens the draft pull request once; later pushes only update the branch. */
  async publish(job: JobRow, linked: LinkedFactoryProject): Promise<JobRow> {
    const { link, host } = linked;
    if (!job.worktreePath || !job.branch || !host.token) {
      throw new Error('job has nothing to publish');
    }
    await this.branches.push(job.worktreePath, {
      remoteUrl: remoteUrlFor(host, link.owner, link.repo),
      token: host.token,
      branch: job.branch,
    });
    if (job.prNumber) return job;
    const existing = await this.github.findPullRequest(
      host,
      link.owner,
      link.repo,
      job.branch,
    );
    const pullRequest =
      existing ??
      (await this.github.createPullRequest(host, link.owner, link.repo, {
        head: job.branch,
        base: link.baseBranch,
        title: `${job.issueTitle} (#${job.issueNumber})`.slice(0, 250),
        body: await this.body(job),
        draft: true,
      }));
    const patch = {
      prNumber: pullRequest.number,
      prNodeId: pullRequest.nodeId,
    };
    await this.lifecycle.patchJob(job.id, patch);
    return { ...job, ...patch };
  }

  /** Marks the pull request ready for a human and labels it; a failure is logged, because the job state matters more. */
  async flagNeedsHuman(
    job: JobRow,
    linked: LinkedFactoryProject,
  ): Promise<void> {
    if (!job.prNumber || !job.prNodeId) return;
    const { link, host } = linked;
    try {
      await this.github.markPullRequestReady(host, job.prNodeId);
      await this.github.addLabels(host, link.owner, link.repo, job.prNumber, [
        NEEDS_HUMAN_LABEL,
      ]);
    } catch (error) {
      this.logger.warn(
        `Pull request update failed job=${job.id} reason=${error instanceof Error ? error.name : 'error'}`,
      );
    }
  }

  private async body(job: JobRow): Promise<string> {
    const [spec] = await this.database
      .requireDatabase()
      .select()
      .from(factoryArtifacts)
      .where(
        and(
          eq(factoryArtifacts.jobId, job.id),
          eq(factoryArtifacts.kind, 'spec'),
        ),
      )
      .orderBy(desc(factoryArtifacts.createdAt))
      .limit(1);
    const where = this.config.webUrl
      ? `${this.config.webUrl} (job ${job.id})`
      : `job ${job.id}`;
    return [
      `Closes #${job.issueNumber}`,
      '',
      spec ? spec.body.slice(0, MAX_SPEC_CHARS) : '',
      '',
      '---',
      `Opened by the software factory, ${where}.`,
    ].join('\n');
  }
}
