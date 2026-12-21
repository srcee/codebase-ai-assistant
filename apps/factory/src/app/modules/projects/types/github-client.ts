import type { FactoryGitHubHost } from '../../../config/factory-config';
import type { FactoryIssue, FactoryIssueDetail } from './factory-project';

export type CollaboratorPermission =
  | 'admin'
  | 'maintain'
  | 'write'
  | 'triage'
  | 'read'
  | 'none';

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

  abstract getIssueComments(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    issueNumber: number,
  ): Promise<Array<{ author: string; body: string; createdAt: string }>>;

  abstract postIssueComment(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    issueNumber: number,
    body: string,
  ): Promise<void>;

  abstract removeIssueLabel(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    issueNumber: number,
    label: string,
  ): Promise<void>;

  /** Who added the label most recently, read from the issue timeline; null when no event names an actor. */
  abstract getLabelActor(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    issueNumber: number,
    label: string,
  ): Promise<string | null>;

  abstract getCollaboratorPermission(
    host: FactoryGitHubHost,
    owner: string,
    repo: string,
    login: string,
  ): Promise<CollaboratorPermission>;
}
