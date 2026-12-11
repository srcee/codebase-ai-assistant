import type { ContentKind, Locator, SourceKind } from './locators';

/** Same limits as `SearchRequest`. With no scope, every shareable source is searched. */
export interface RetrieveRequest {
  query: string;
  sourceIds?: string[];
  projectId?: string;
}

/** A passage for an external client; it has no score or rank, which only mean something inside one response. */
export interface RetrievedEvidence {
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
  /** Requested sources left out because they are private. */
  excludedSourceCount: number;
}

export interface RetrieveScopeSource {
  id: string;
  name: string;
  kind: SourceKind;
}

export interface RetrieveScopeProject {
  id: string;
  name: string;
  shareableSourceCount: number;
  excludedSourceCount: number;
}

/** Shareable sources and the projects containing at least one; no paths and no private source names. */
export interface RetrieveScopesResponse {
  sources: RetrieveScopeSource[];
  projects: RetrieveScopeProject[];
}
