import type { FactoryGitHubHost } from '../../../config/factory-config';
import type { FactoryIssue } from './factory-project';

export abstract class GitHubClient {
  abstract repositoryReadable(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
  ): Promise<boolean>;

  abstract listOpenIssues(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    label: string,
  ): Promise<FactoryIssue[]>;
}
