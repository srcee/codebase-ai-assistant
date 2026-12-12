import type { UploadDocumentsResponse } from '@codebase-ai/contracts';
import { toApiError } from './http';

/** A file and the path it takes inside the source; a dropped file has no `webkitRelativePath`. */
export interface UploadCandidate {
  path: string;
  file: File;
}

/** Uses XMLHttpRequest because fetch cannot report upload progress. One call sends one batch. */
export function uploadBatch(
  sourceId: string,
  files: readonly UploadCandidate[],
  complete: boolean,
  onProgress: (fraction: number) => void,
): Promise<UploadDocumentsResponse> {
  const form = new FormData();
  for (const { path, file } of files) {
    // The API pairs each file with the path field sent right before it.
    form.append('path', path);
    form.append('file', file);
  }
  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open('POST', `/api/sources/${sourceId}/files?complete=${complete}`);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => {
      const response = new Response(request.responseText, {
        status: request.status,
      });
      if (response.ok) {
        response.json().then(resolve, reject);
      } else {
        toApiError(response).then(reject, reject);
      }
    };
    request.onerror = () =>
      reject(new Error('The upload stopped before the API answered.'));
    request.send(form);
  });
}
