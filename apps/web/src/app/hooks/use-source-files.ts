import type {
  DocumentSummary,
  Page,
  SkippedUpload,
  SourceKind,
  UploadLimits,
} from '@codebase-ai/contracts';
import { useCallback, useEffect, useState } from 'react';
import { deleteResource, errorMessage, getJson } from '../api/http';
import { type UploadCandidate, uploadBatch } from '../api/upload-files';
import {
  type ClientSkip,
  filterUpload,
  inBatches,
} from '../utils/upload-filters';

export interface UploadProgress {
  /** 1-based number of the batch being sent. */
  batch: number;
  batches: number;
  /** Progress of that batch, 0 to 1. */
  fraction: number;
}

export interface UploadOutcome {
  stored: number;
  unchanged: number;
  /** Files the server skipped. */
  skipped: SkippedUpload[];
  /** Files the browser did not send. */
  clientSkipped: ClientSkip[];
}

/** Files of an uploaded source, with batched upload and delete; `onChanged` runs after either succeeds. */
export function useSourceFiles(
  sourceId: string,
  kind: SourceKind,
  limits: UploadLimits,
  onChanged: () => void,
) {
  const [items, setItems] = useState<DocumentSummary[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [progress, setProgress] = useState<UploadProgress | null>(null);
  const [result, setResult] = useState<UploadOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);
  const base = `/sources/${sourceId}/files`;

  const load = useCallback(
    async (cursor?: string) => {
      try {
        const query = cursor ? `?cursor=${encodeURIComponent(cursor)}` : '';
        const page = await getJson<Page<DocumentSummary>>(`${base}${query}`);
        setItems((current) =>
          cursor ? [...current, ...page.items] : page.items,
        );
        setNextCursor(page.nextCursor);
        setError(null);
      } catch (caught) {
        setError(errorMessage(caught));
      }
    },
    [base],
  );

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = useCallback(() => {
    if (nextCursor) void load(nextCursor);
  }, [load, nextCursor]);

  const upload = useCallback(
    async (
      candidates: readonly UploadCandidate[],
      skippedFolders: readonly string[] = [],
    ) => {
      if (candidates.length === 0 && skippedFolders.length === 0) return;
      const { send, skipped } = filterUpload(candidates, kind, limits);
      const outcome: UploadOutcome = {
        stored: 0,
        unchanged: 0,
        skipped: [],
        clientSkipped: [
          ...skippedFolders.map(
            (path): ClientSkip => ({ path, reason: 'excluded-folder' }),
          ),
          ...skipped,
        ],
      };
      setResult(null);
      setError(null);
      const batches = inBatches(send, limits.maxFilesPerBatch);
      try {
        for (const [index, batch] of batches.entries()) {
          const progressOf = (fraction: number) =>
            setProgress({
              batch: index + 1,
              batches: batches.length,
              fraction,
            });
          progressOf(0);
          // Only the last batch asks the API to index, so a large folder is indexed once.
          const response = await uploadBatch(
            sourceId,
            batch,
            index === batches.length - 1,
            progressOf,
          );
          outcome.stored += response.stored.length;
          outcome.unchanged += response.unchanged.length;
          outcome.skipped.push(...response.skipped);
        }
        await load();
        onChanged();
      } catch (caught) {
        setError(errorMessage(caught));
      } finally {
        setResult(outcome);
        setProgress(null);
      }
    },
    [kind, limits, sourceId, load, onChanged],
  );

  const remove = useCallback(
    async (fileId: string) => {
      try {
        await deleteResource(`${base}/${fileId}`);
        setItems((current) => current.filter((item) => item.id !== fileId));
        setError(null);
        onChanged();
      } catch (caught) {
        setError(errorMessage(caught));
      }
    },
    [base, onChanged],
  );

  return {
    items,
    hasMore: nextCursor !== null,
    progress,
    result,
    error,
    loadMore,
    upload,
    remove,
  };
}
