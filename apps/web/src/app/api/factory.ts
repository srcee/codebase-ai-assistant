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

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/factory-api${path}`, init);
  if (!response.ok) {
    let message = 'Eddie unavailable';
    try {
      const body = (await response.json()) as { message?: unknown };
      if (typeof body.message === 'string') message = body.message;
    } catch {
      // The service may be down or return a non-JSON proxy error.
    }
    throw new FactoryApiError(response.status, message);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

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
