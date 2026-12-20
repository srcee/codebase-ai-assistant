import { Injectable } from '@nestjs/common';
import type { FactoryGitHubHost } from '../../../config/factory-config';
import { FactoryEgressError } from '../../egress/errors/factory-egress.error';
import { FactoryEgressHttpClient } from '../../egress/services/factory-egress-http-client.service';
import {
  type GitHubIssueWire,
  gitHubIssueWireSchema,
  gitHubIssuesWireSchema,
} from '../types/github-issue-wire';
import type { FactoryIssueDetail } from '../types/factory-project';
import { GitHubClient } from '../types/github-client';

const MAX_ISSUE_PAGES = 20;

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
