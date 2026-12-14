export interface GrepHit {
  sourceId: string;
  sourceName: string;
  relativePath: string;
  line: number;
  text: string;
}

export interface GrepFileHits {
  sourceId: string;
  sourceName: string;
  relativePath: string;
  hits: number;
}

export interface GrepOutcome {
  matches: GrepHit[];
  totalHits: number;
  fileCount: number;
  files: GrepFileHits[];
  searchedFiles: number;
  skippedPaths: number;
  failedFiles: number;
}

export const EMPTY_GREP_OUTCOME: GrepOutcome = {
  matches: [],
  totalHits: 0,
  fileCount: 0,
  files: [],
  searchedFiles: 0,
  skippedPaths: 0,
  failedFiles: 0,
};
