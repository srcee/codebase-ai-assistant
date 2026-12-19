import { Injectable } from '@nestjs/common';
import type { FactoryGitHubHost } from '../../../config/factory-config';
import { FactoryEgressError } from '../../egress/errors/factory-egress.error';
import { FactoryEgressHttpClient } from '../../egress/services/factory-egress-http-client.service';
import {
  type GitHubIssueWire,
  gitHubIssuesWireSchema,
} from '../types/github-issue-wire';
import { GitHubClient } from '../types/github-client';

const MAX_ISSUE_PAGES = 20;

@Injectable()
export class GitHubRestAdapter implements GitHubClient {
  constructor(private readonly egress: FactoryEgressHttpClient) {}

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
          issue.pull_request === undefined &&
          (issue.labels ?? []).some(
            (candidate) =>
              (typeof candidate === 'string' ? candidate : candidate.name) ===
              label,
          ),
      )
      .map((issue) => ({
        number: issue.number,
        title: issue.title,
        author: issue.user?.login ?? 'unknown',
        labels: (issue.labels ?? []).map((candidate) =>
          typeof candidate === 'string' ? candidate : (candidate.name ?? ''),
        ),
        url: new URL(
          `/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/issues/${issue.number}`,
          host.webUrl,
        ).toString(),
        updatedAt: issue.updated_at,
      }));
  }
}
