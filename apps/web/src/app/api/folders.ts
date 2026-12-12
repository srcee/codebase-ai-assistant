import type {
  AddLinkedSourceRequest,
  CodebaseResponse,
  DocumentCollectionResponse,
  FolderListingResponse,
  FolderRootsResponse,
} from '@codebase-ai/contracts';
import { getJson, sendJson } from './http';

export const getFolderRoots = (): Promise<FolderRootsResponse> =>
  getJson('/folders/roots');

export const listFolders = (
  root: string,
  path: string,
): Promise<FolderListingResponse> =>
  getJson(
    `/folders?${new URLSearchParams({ root, ...(path ? { path } : {}) }).toString()}`,
  );

export const linkFolder = (
  projectId: string,
  request: AddLinkedSourceRequest,
): Promise<CodebaseResponse | DocumentCollectionResponse> =>
  sendJson('POST', `/projects/${projectId}/sources`, request);
