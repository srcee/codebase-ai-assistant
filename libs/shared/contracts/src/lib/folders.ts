import type { SourceKind } from './locators';

/** An allowed root as the browser sees it; the id is opaque and the label is never an absolute path. */
export interface FolderRoot {
  id: string;
  label: string;
}

export interface FolderRootsResponse {
  roots: FolderRoot[];
}

export interface FolderEntry {
  name: string;
  /** The folder holds a `.git` directory, so it is probably a repository. */
  containsGit: boolean;
}

/** Child folder names only, never files. */
export interface FolderListingResponse {
  root: string;
  /** Forward-slash path below the root; empty for the root itself. */
  path: string;
  folders: FolderEntry[];
  /** More folders exist than the listing cap shows. */
  truncated: boolean;
}

/** Links a folder picked in the folder browser to a project. */
export interface AddLinkedSourceRequest {
  kind: SourceKind;
  origin?: 'folder';
  root: string;
  path: string;
  /** Defaults to the folder name. */
  name?: string;
}

/** Creates an empty source whose files are uploaded afterwards. */
export interface AddUploadedSourceRequest {
  kind: SourceKind;
  origin: 'upload';
  name: string;
}

export type AddSourceRequest =
  | AddLinkedSourceRequest
  | AddUploadedSourceRequest;

export interface RelinkSourceRequest {
  root: string;
  path: string;
}
