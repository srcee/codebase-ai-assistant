export interface ResolvedRole {
  connectionId: string;
  model: string;
  promptVersion: string;
}

export interface AgentRunContext {
  role: ResolvedRole;
  /** The job stops before a call once its recorded cost has reached this. */
  budgetUsd: number | null;
}

export interface IssueText {
  title: string;
  body: string;
  comments: Array<{ author: string; body: string }>;
}
