import type { ContentKind, Locator, SourceKind } from './locators';

/** Same limits as `SearchRequest`. `sourceIds` needs `projectId`; with no scope, every public project is searched. */
export interface RetrieveRequest {
  query: string;
  projectId?: string;
  /** Sources inside `projectId`. */
  sourceIds?: string[];
  /** Passages to return, 1 to 30; the server's default applies without it. */
  limit?: number;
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
  /**
   * Distinct passages either search found before the limit was applied. Each search caps its own
   * candidates, so this is not a total number of matches.
   */
  candidateCount: number;
  /** True when candidates were left out of `results`; the list is ranked, not exhaustive. */
  truncated: boolean;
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

/** Asks the API for a token that reads one shared project's retrieval routes and nothing else. */
export interface RetrievalTokenRequest {
  projectId: string;
  /** 60 to 14400 seconds. */
  ttlSeconds: number;
}

export interface RetrievalTokenResponse {
  /** Names the token for revoking it; the token itself is shown only once. */
  id: string;
  token: string;
  expiresAt: string;
}
