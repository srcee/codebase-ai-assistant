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

export interface ProjectResponse {
  id: string;
  name: string;
  description: string | null;
  /** Every source of the project inherits it; `local` until the user makes the project public. */
  privacyMode: PrivacyMode;
  /** Null until the mode is changed for the first time. */
  privacyModeChangedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

/** One job per source of the project; a source that already has an active job is reported, not queued again. */
export interface ProjectSyncResponse {
  started: IndexJobResponse[];
  alreadyActive: IndexJobResponse[];
}
