import type { SourceOrigin, SourceStatus } from './locators';

export type CodebaseStatus = SourceStatus;

export interface CreateCodebaseRequest {
  projectId: string;
  /** Absolute path of a directory inside one of the allowed repository roots. */
  path: string;
  /** Defaults to the directory name. */
  name?: string;
}

export interface CodebaseResponse {
  id: string;
  projectId: string;
  name: string;
  origin: SourceOrigin;
  /** Forward-slash path relative to its allowed root; null if no configured root contains it any more. */
  relativePath: string | null;
  status: CodebaseStatus;
  lastIndexedCommit: string | null;
  createdAt: string;
  updatedAt: string;
}
