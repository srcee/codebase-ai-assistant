export interface FactoryIssue {
  number: number;
  title: string;
  author: string;
  labels: string[];
  url: string;
  updatedAt: string;
}

export interface FactoryIssueDetail extends FactoryIssue {
  open: boolean;
  pullRequest: boolean;
  body?: string;
}

export interface AssistantPublicProject {
  id: string;
  name: string;
}
