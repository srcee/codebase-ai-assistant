import type { ContentKind, Locator, SourceKind } from './locators';

/** Same limits as `SearchRequest`. `sourceIds` needs `projectId`; with no scope, every public project is searched. */
export interface RetrieveRequest {
  query: string;
  projectId?: string;
  /** Sources inside `projectId`. */
  sourceIds?: string[];
}

/** A passage for an external client; it has no score or rank, which only mean something inside one response. */
export interface RetrievedEvidence {
  projectId: string;
  projectName: string;
  sourceId: string;
  sourceName: string;
  sourceKind: SourceKind;
  /** Path inside the source, never a path on disk. */
  relativePath: string;
  title: string | null;
  contentKind: ContentKind;
  locator: Locator;
  /** The locator formatted for citing, for example `L10-L24`. */
  location: string;
  content: string;
}

export interface RetrieveResponse {
  results: RetrievedEvidence[];
}

export interface RetrieveScopeSource {
  id: string;
  name: string;
  kind: SourceKind;
}

export interface RetrieveScopeProject {
  id: string;
  name: string;
  sources: RetrieveScopeSource[];
}

/** Public projects and their sources; no paths, and private projects are not named. */
export interface RetrieveScopesResponse {
  projects: RetrieveScopeProject[];
}
