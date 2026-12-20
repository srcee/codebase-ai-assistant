export interface FactoryHost {
  id: string;
  label: string;
  webUrl: string;
  tokenConfigured: boolean;
}

export interface FactoryProject {
  projectId: string;
  name: string | null;
  status: 'public' | 'project-not-public';
  repository: {
    hostId: string;
    owner: string;
    repo: string;
    baseBranch: string;
    label: string;
    enabled: boolean;
    tokenConfigured: boolean;
    hostLabel: string | null;
  } | null;
}

export interface FactoryIssue {
  number: number;
  title: string;
  author: string;
  labels: string[];
  url: string;
  updatedAt: string;
}

export interface FactoryLinkResponse {
  projectId: string;
  hostId: string;
  hostLabel: string;
  owner: string;
  repo: string;
  baseBranch: string;
  label: string;
  tokenConfigured: boolean;
  repositoryReadable: boolean;
}

export class FactoryApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'FactoryApiError';
  }
}

export type FactoryJobStatus =
  | 'queued'
  | 'intake'
  | 'needs_info'
  | 'spec'
  | 'build'
  | 'gate'
  | 'review'
  | 'approve'
  | 'awaiting_merge'
  | 'needs_human'
  | 'merged'
  | 'closed'
  | 'rejected'
  | 'failed'
  | 'paused';

export interface FactoryJob {
  id: string;
  projectId: string;
  issueNumber: number;
  issueTitle: string;
  status: FactoryJobStatus;
  waitReason: string | null;
  risk: string | null;
  surfaces: string[];
  branch: string | null;
  prNumber: number | null;
  roundCount: number;
  diskUsageBytes: number | null;
  createdAt: string;
  updatedAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface FactoryJobEvent {
  id: string;
  fromStatus: string | null;
  toStatus: string;
  waitReason: string | null;
  actor: string;
  reasonCode: string;
  note: string | null;
  createdAt: string;
}

export interface FactoryJobRound {
  id: string;
  roundNumber: number;
  gateResult: 'pass' | 'fail' | 'error' | null;
  startedAt: string;
  finishedAt: string | null;
}

export interface FactoryJobArtifact {
  id: string;
  roundId: string | null;
  kind: string;
  verdict: string | null;
  body: string;
  createdAt: string;
}

export interface FactoryJobDetail {
  job: FactoryJob;
  events: FactoryJobEvent[];
  rounds: FactoryJobRound[];
  artifacts: FactoryJobArtifact[];
}

export interface FactoryProjectSettings {
  projectId: string;
  concurrency: number;
  checksCommand: string;
  checkTimeoutSeconds: number;
  checkEnvironment: Record<string, string>;
  protectedPaths: string[];
  worktreeRetentionHours: number;
  updatedAt: string | null;
}

export type FactoryProjectSettingsInput = Omit<
  FactoryProjectSettings,
  'projectId' | 'updatedAt'
>;

export interface FactoryVerifyResult {
  result: 'pass' | 'fail' | 'error';
  reason: string;
  exitCode: number | null;
  durationMs: number;
  timedOut: boolean;
  truncated: boolean;
  output: string;
  baseBranch: string;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/factory-api${path}`, init);
  if (!response.ok) {
    let message = 'Eddie unavailable';
    try {
      const body = (await response.json()) as { message?: unknown };
      if (typeof body.message === 'string') message = body.message;
      if (Array.isArray(body.message)) message = body.message.join(' ');
    } catch {
      // The service may be down or return a non-JSON proxy error.
    }
    throw new FactoryApiError(response.status, message);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

const jsonBody = (method: string, body?: unknown): RequestInit =>
  body === undefined
    ? { method }
    : {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      };

const projectPath = (projectId: string) =>
  `/factory/projects/${encodeURIComponent(projectId)}`;
const jobPath = (jobId: string) => `/factory/jobs/${encodeURIComponent(jobId)}`;

export const getFactoryHosts = (): Promise<FactoryHost[]> =>
  request('/factory/hosts');

export const getFactoryProjects = (): Promise<FactoryProject[]> =>
  request('/factory/projects');

export const getFactoryIssues = (projectId: string): Promise<FactoryIssue[]> =>
  request(`/factory/projects/${encodeURIComponent(projectId)}/issues`);

export const linkFactoryProject = (
  projectId: string,
  input: {
    hostId: string;
    owner: string;
    repo: string;
    baseBranch: string;
    label: string;
  },
): Promise<FactoryLinkResponse> =>
  request(`/factory/projects/${encodeURIComponent(projectId)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });

export const unlinkFactoryProject = (projectId: string): Promise<void> =>
  request(`/factory/projects/${encodeURIComponent(projectId)}`, {
    method: 'DELETE',
  });

export const getFactoryJobs = (projectId: string): Promise<FactoryJob[]> =>
  request(`${projectPath(projectId)}/jobs`);

export const getFactoryJob = (jobId: string): Promise<FactoryJobDetail> =>
  request(jobPath(jobId));

export const createFactoryJob = (
  projectId: string,
  issueNumber: number,
): Promise<FactoryJob> =>
  request(`${projectPath(projectId)}/jobs`, jsonBody('POST', { issueNumber }));

export const pauseFactoryJob = (jobId: string): Promise<FactoryJob> =>
  request(`${jobPath(jobId)}/pause`, jsonBody('POST'));

export const resumeFactoryJob = (jobId: string): Promise<FactoryJob> =>
  request(`${jobPath(jobId)}/resume`, jsonBody('POST'));

export const rejectFactoryJob = (
  jobId: string,
  reason: string,
): Promise<FactoryJob> =>
  request(`${jobPath(jobId)}/reject`, jsonBody('POST', { reason }));

export const runFactoryGate = (jobId: string): Promise<FactoryJob> =>
  request(`${jobPath(jobId)}/gate`, jsonBody('POST'));

export const getFactorySettings = (
  projectId: string,
): Promise<FactoryProjectSettings> =>
  request(`${projectPath(projectId)}/settings`);

export const saveFactorySettings = (
  projectId: string,
  input: FactoryProjectSettingsInput,
): Promise<FactoryProjectSettings> =>
  request(`${projectPath(projectId)}/settings`, jsonBody('PUT', input));

export const verifyFactoryProject = (
  projectId: string,
): Promise<FactoryVerifyResult> =>
  request(`${projectPath(projectId)}/verify`, jsonBody('POST'));
