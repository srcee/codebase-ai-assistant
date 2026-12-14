import type { IndexJobHistoryResponse } from '@codebase-ai/contracts';
import { useEffect, useState } from 'react';
import { errorMessage, getJson } from '../api/http';

export const HISTORY_LIMIT = 20;

export interface HistorySource {
  id: string;
  /** Runs are read again when this changes, such as when a source goes from indexing to ready. */
  refreshKey: string;
}

/** Past runs of several sources, by source id; a source that cannot be read is reported in `errors`. */
export function useIndexHistory(sources: HistorySource[]) {
  const [histories, setHistories] = useState<
    Record<string, IndexJobHistoryResponse>
  >({});
  const [errors, setErrors] = useState<string[]>([]);
  const key = sources
    .map((source) => `${source.id}:${source.refreshKey}`)
    .join('|');

  useEffect(() => {
    let current = true;
    const ids = key ? key.split('|').map((entry) => entry.split(':')[0]) : [];
    void Promise.allSettled(
      ids.map((id) =>
        getJson<IndexJobHistoryResponse>(
          `/sources/${id}/index-jobs?limit=${HISTORY_LIMIT}`,
        ),
      ),
    ).then((results) => {
      if (!current) return;
      const loaded: Record<string, IndexJobHistoryResponse> = {};
      const failed: string[] = [];
      results.forEach((result, index) => {
        if (result.status === 'fulfilled') loaded[ids[index]] = result.value;
        else failed.push(errorMessage(result.reason));
      });
      setHistories(loaded);
      setErrors(failed);
    });
    return () => {
      current = false;
    };
  }, [key]);

  return { histories, errors };
}
