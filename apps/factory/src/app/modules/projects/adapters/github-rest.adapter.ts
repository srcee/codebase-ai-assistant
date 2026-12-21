import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import type { FactoryGitHubHost } from '../../../config/factory-config';
import { FactoryEgressError } from '../../egress/errors/factory-egress.error';
import { FactoryEgressHttpClient } from '../../egress/services/factory-egress-http-client.service';
import {
  type GitHubIssueWire,
  gitHubIssueWireSchema,
  gitHubIssuesWireSchema,
} from '../types/github-issue-wire';
import type { FactoryIssueDetail } from '../types/factory-project';
import {
  type CollaboratorPermission,
  GitHubClient,
  type PullRequestRef,
} from '../types/github-client';
import {
  gitHubPermissionWireSchema,
  gitHubTimelineWireSchema,
} from '../types/github-authority-wire';

const MAX_ISSUE_PAGES = 20;
const pullRequestWire = z.object({
  number: z.number().int().positive(),
  node_id: z.string().min(1),
  html_url: z.string().min(1),
});
const toPullRequest = (
  wire: z.infer<typeof pullRequestWire>,
): PullRequestRef => ({
  number: wire.number,
  nodeId: wire.node_id,
  url: wire.html_url,
});
const MAX_TIMELINE_PAGES = 10;
const PERMISSIONS: readonly CollaboratorPermission[] = [
  'admin',
  'maintain',
  'write',
  'triage',
  'read',
];

function labelNames(issue: GitHubIssueWire): string[] {
  return (issue.labels ?? []).map((candidate) =>
    typeof candidate === 'string' ? candidate : (candidate.name ?? ''),
  );
}

function toIssue(
  host: FactoryGitHubHost,
  owner: string,
  repo: string,
  issue: GitHubIssueWire,
) {
  return {
    number: issue.number,
    title: issue.title,
    author: issue.user?.login ?? 'unknown',
    labels: labelNames(issue),
    url: new URL(
      `/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issue.number}`,
      host.webUrl,
    ).toString(),
    updatedAt: issue.updated_at,
  };
}

@Injectable()
export class GitHubRestAdapter implements GitHubClient {
  constructor(private readonly egress: FactoryEgressHttpClient) {}

  async findPullRequest(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    branch: string,
  ): Promise<PullRequestRef | null> {
    const query = new URLSearchParams({
      state: 'open',
      head: `${owner}:${branch}`,
      per_page: '1',
    });
    const body = await this.egress.getGitHubJson<unknown>(
      host,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls?${query}`,
    );
    const parsed = z.array(pullRequestWire).safeParse(body);
    if (!parsed.success) throw new FactoryEgressError('invalid-response');
    return parsed.data[0] ? toPullRequest(parsed.data[0]) : null;
  }

  async createPullRequest(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    input: {
      head: string;
      base: string;
      title: string;
      body: string;
      draft: boolean;
    },
  ): Promise<PullRequestRef> {
    const body = await this.egress.sendGitHubJson<unknown>(
      host,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/pulls`,
      'POST',
      input,
    );
    const parsed = pullRequestWire.safeParse(body);
    if (!parsed.success) throw new FactoryEgressError('invalid-response');
    return toPullRequest(parsed.data);
  }

  async markPullRequestReady(
    host: FactoryGitHubHost,
    nodeId: string,
  ): Promise<void> {
    await this.egress.graphqlGitHub(
      host,
      'mutation($id: ID!) { markPullRequestReadyForReview(input: { pullRequestId: $id }) { pullRequest { id } } }',
      { id: nodeId },
    );
  }

  async addLabels(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    issueNumber: number,
    labels: string[],
  ): Promise<void> {
    await this.egress.sendGitHubJson<unknown>(
      host,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}/labels`,
      'POST',
      { labels },
    );
  }

  async getIssueComments(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    issueNumber: number,
  ): Promise<Array<{ author: string; body: string; createdAt: string }>> {
    const body = await this.egress.getGitHubJson<
      Array<{
        user?: { login?: string } | null;
        body?: string;
        created_at?: string;
      }>
    >(
      host,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}/comments`,
    );
    return body.map((comment) => ({
      author: comment.user?.login ?? 'unknown',
      body: comment.body ?? '',
      createdAt: comment.created_at ?? '',
    }));
  }

  async postIssueComment(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    issueNumber: number,
    body: string,
  ): Promise<void> {
    await this.egress.mutateGitHubJson(
      host,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}/comments`,
      'POST',
      { body },
    );
  }

  async removeIssueLabel(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    issueNumber: number,
    label: string,
  ): Promise<void> {
    await this.egress.mutateGitHubJson(
      host,
      `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}/labels/${encodeURIComponent(label)}`,
      'DELETE',
    );
  }

  async getLabelActor(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    issueNumber: number,
    label: string,
  ): Promise<string | null> {
    let actor: string | null = null;
    for (let page = 1; page <= MAX_TIMELINE_PAGES; page += 1) {
      const body = await this.egress.getGitHubJson<unknown>(
        host,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}/timeline?per_page=100&page=${page}`,
      );
      const parsed = gitHubTimelineWireSchema.safeParse(body);
      if (!parsed.success) throw new FactoryEgressError('invalid-response');
      for (const event of parsed.data) {
        if (event.event === 'labeled' && event.label?.name === label) {
          actor = event.actor?.login ?? null;
        }
      }
      if (parsed.data.length < 100) return actor;
    }
    // The newest events may be on a page we did not read, so no answer is safer than a stale one.
    throw new FactoryEgressError('invalid-response');
  }

  async getCollaboratorPermission(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    login: string,
  ): Promise<CollaboratorPermission> {
    let body: unknown;
    try {
      body = await this.egress.getGitHubJson<unknown>(
        host,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/collaborators/${encodeURIComponent(login)}/permission`,
      );
    } catch (error) {
      if (error instanceof FactoryEgressError && error.status === 404) {
        return 'none';
      }
      throw error;
    }
    const parsed = gitHubPermissionWireSchema.safeParse(body);
    if (!parsed.success) throw new FactoryEgressError('invalid-response');
    // `role_name` tells maintain and triage apart; `permission` folds them into write and read.
    const name = parsed.data.role_name ?? parsed.data.permission;
    return PERMISSIONS.find((permission) => permission === name) ?? 'none';
  }

  async getIssue(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    issueNumber: number,
  ): Promise<FactoryIssueDetail | null> {
    let body: unknown;
    try {
      body = await this.egress.getGitHubJson<unknown>(
        host,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issueNumber}`,
      );
    } catch (error) {
      if (error instanceof FactoryEgressError && error.status === 404) {
        return null;
      }
      throw error;
    }
    const parsed = gitHubIssueWireSchema.safeParse(body);
    if (!parsed.success) throw new FactoryEgressError('invalid-response');
    return {
      ...toIssue(host, owner, repo, parsed.data),
      open: parsed.data.state === 'open',
      pullRequest: parsed.data.pull_request !== undefined,
      body: parsed.data.body ?? '',
    };
  }

  async repositoryReadable(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
  ): Promise<boolean> {
    try {
      await this.egress.getGitHubJson(
        host,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`,
      );
      return true;
    } catch (error) {
      if (
        error instanceof FactoryEgressError &&
        [401, 403, 404].includes(error.status ?? 0)
      ) {
        return false;
      }
      throw error;
    }
  }

  async listOpenIssues(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    label: string,
  ) {
    const results: GitHubIssueWire[] = [];
    for (let page = 1; page <= MAX_ISSUE_PAGES; page += 1) {
      const query = new URLSearchParams({
        state: 'open',
        labels: label,
        per_page: '100',
        page: String(page),
      });
      const body = await this.egress.getGitHubJson<unknown>(
        host,
        `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues?${query}`,
      );
      const parsed = gitHubIssuesWireSchema.safeParse(body);
      if (!parsed.success) throw new FactoryEgressError('invalid-response');
      const response = parsed.data;
      results.push(...response);
      if (response.length < 100) break;
      if (page === MAX_ISSUE_PAGES) {
        throw new FactoryEgressError('invalid-response');
      }
    }
    return results
      .filter(
        (issue) =>
          issue.pull_request === undefined && labelNames(issue).includes(label),
      )
      .map((issue) => toIssue(host, owner, repo, issue));
  }
}
