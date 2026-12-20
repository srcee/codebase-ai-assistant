import type { FactoryGitHubHost } from '../../../config/factory-config';
import type { FactoryIssue, FactoryIssueDetail } from './factory-project';

export abstract class GitHubClient {
  abstract repositoryReadable(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
  ): Promise<boolean>;

  abstract getIssue(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    issueNumber: number,
  ): Promise<FactoryIssueDetail | null>;

  abstract listOpenIssues(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    label: string,
  ): Promise<FactoryIssue[]>;
}
