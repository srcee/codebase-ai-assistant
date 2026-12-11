import type { IndexJobResponse } from './index-jobs';
import type { PrivacyMode } from './privacy';

export interface CreateProjectRequest {
  name: string;
  description?: string | null;
}

export interface UpdateProjectRequest {
  name?: string;
  description?: string | null;
}

export interface ReplaceProjectSourcesRequest {
  sourceIds: string[];
}

export interface ProjectResponse {
  id: string;
  name: string;
  description: string | null;
  sourceIds: string[];
  /** `shareable` only when the project has sources and all of them are shareable. */
  effectiveMode: PrivacyMode;
  shareableSourceCount: number;
  localSourceCount: number;
  createdAt: string;
  updatedAt: string;
}

/** One job per source of the project; a source that already has an active job is reported, not queued again. */
export interface ProjectSyncResponse {
  started: IndexJobResponse[];
  alreadyActive: IndexJobResponse[];
}
