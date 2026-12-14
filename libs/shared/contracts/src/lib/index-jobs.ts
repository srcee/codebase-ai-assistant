export type IndexJobStatus = 'queued' | 'running' | 'succeeded' | 'failed';

export interface IndexJobResponse {
  id: string;
  sourceId: string;
  status: IndexJobStatus;
  filesDiscovered: number;
  filesIndexed: number;
  filesSkipped: number;
  filesFailed: number;
  chunksWritten: number;
  /** Sanitized; never contains file contents or paths outside the repository. */
  errorSummary: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
}

export interface IndexedFileIssue {
  relativePath: string;
  /** `removed`: the file is gone from the folder, and its index was deleted by the latest job. */
  status: 'skipped' | 'failed' | 'removed';
  /** A skip reason id, a failure kind, or `removed`; never file contents. */
  reason: string | null;
}

export interface LatestIndexJobResponse {
  job: IndexJobResponse;
  /** Removed, skipped, and failed files from the latest run, capped. */
  issues: IndexedFileIssue[];
}

export interface IndexJobHistoryItem {
  job: IndexJobResponse;
  /** Files that this run found gone from the folder and deleted from the index. */
  filesRemoved: number;
}

export interface IndexJobHistoryResponse {
  /** Newest first. */
  items: IndexJobHistoryItem[];
}
