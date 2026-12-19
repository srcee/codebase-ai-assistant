export interface FactoryIssue {
  number: number;
  title: string;
  author: string;
  labels: string[];
  url: string;
  updatedAt: string;
}

export interface GitHubIssueWire {
  number: number;
  title: string;
  user?: { login?: string } | null;
  labels?: Array<{ name?: string } | string>;
  html_url: string;
  updated_at: string;
  pull_request?: unknown;
}

export interface AssistantPublicProject {
  id: string;
  name: string;
}
