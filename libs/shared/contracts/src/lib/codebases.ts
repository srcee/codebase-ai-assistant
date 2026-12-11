import type { PrivacyMode } from './privacy';
import type { SourceStatus } from './locators';

export type CodebaseStatus = SourceStatus;

export interface CreateCodebaseRequest {
  /** Absolute path of a directory inside one of the allowed repository roots. */
  path: string;
  /** Defaults to the directory name. */
  name?: string;
}

export interface CodebaseResponse {
  id: string;
  name: string;
  /** Forward-slash path relative to its allowed root; null if no configured root contains it any more. */
  relativePath: string | null;
  status: CodebaseStatus;
  privacyMode: PrivacyMode;
  lastIndexedCommit: string | null;
  createdAt: string;
  updatedAt: string;
}
