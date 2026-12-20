import { useCallback, useEffect, useState } from 'react';
import {
  type FactoryIssue,
  type FactoryJob,
  FactoryApiError,
  getFactoryIssues,
  getFactoryJobs,
} from '../api/factory';
import { errorMessage } from '../api/http';

const JOB_POLL_MS = 5_000;
// Issues come from GitHub, so they are read far less often than jobs.
const ISSUE_POLL_MS = 60_000;

export interface FactoryBoardState {
  issues: FactoryIssue[];
  jobs: FactoryJob[];
  loading: boolean;
  error: string | null;
  /** The factory answered 403: the project is no longer public. */
  notPublic: boolean;
  refresh: () => Promise<void>;
}

export function useFactoryBoard(projectId: string): FactoryBoardState {
  const [issues, setIssues] = useState<FactoryIssue[]>([]);
  const [jobs, setJobs] = useState<FactoryJob[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notPublic, setNotPublic] = useState(false);

  const report = useCallback((caught: unknown) => {
    if (caught instanceof FactoryApiError && caught.status === 403) {
      setNotPublic(true);
    }
    setError(errorMessage(caught));
  }, []);

  const refreshJobs = useCallback(async () => {
    try {
      setJobs(await getFactoryJobs(projectId));
      setError(null);
    } catch (caught) {
      report(caught);
    } finally {
      setLoading(false);
    }
  }, [projectId, report]);

  const refreshIssues = useCallback(async () => {
    try {
      setIssues(await getFactoryIssues(projectId));
      setError(null);
    } catch (caught) {
      report(caught);
    }
  }, [projectId, report]);

  useEffect(() => {
    void refreshJobs();
    void refreshIssues();
    const jobTimer = setInterval(() => void refreshJobs(), JOB_POLL_MS);
    const issueTimer = setInterval(() => void refreshIssues(), ISSUE_POLL_MS);
    return () => {
      clearInterval(jobTimer);
      clearInterval(issueTimer);
    };
  }, [refreshJobs, refreshIssues]);

  const refresh = useCallback(async () => {
    await Promise.all([refreshJobs(), refreshIssues()]);
  }, [refreshJobs, refreshIssues]);

  return { issues, jobs, loading, error, notPublic, refresh };
}
