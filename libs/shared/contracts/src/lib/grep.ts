/** `exact` finds the text anywhere in a line, `word` only as a whole word, `regex` is a PostgreSQL POSIX pattern. */
export type GrepMode = 'exact' | 'word' | 'regex';

/** Same scope rules as `RetrieveRequest`; only code repositories are searched. */
export interface GrepRequest {
  pattern: string;
  /** Defaults to `exact`. */
  mode?: GrepMode;
  /** Defaults to false. */
  caseSensitive?: boolean;
  /** `*` stays inside a folder, `**` crosses folders; a glob without `/` matches the file name at any depth. */
  pathGlob?: string;
  projectId?: string;
  sourceIds?: string[];
}

export interface GrepMatch {
  projectId: string;
  projectName: string;
  sourceId: string;
  sourceName: string;
  /** Path inside the source, never a path on disk. */
  relativePath: string;
  /** 1-based line in the file. */
  line: number;
  /** The matching line, cut to a fixed length. */
  text: string;
}

export interface GrepFileCount {
  projectId: string;
  projectName: string;
  sourceId: string;
  sourceName: string;
  relativePath: string;
  hits: number;
}

export interface GrepResponse {
  /** At most a fixed number of hits, ordered by source, path, and line. */
  matches: GrepMatch[];
  /** Every matching line, counted even when `matches` is cut. */
  totalHits: number;
  /** Files with at least one hit. */
  fileCount: number;
  /** True when `totalHits` is larger than `matches`. */
  truncated: boolean;
  /**
   * Files with their hit counts, most hits first and cut at a fixed number. With `pathGlob`, it lists
   * every indexed file the glob matches, so a file with 0 hits shows that the pattern is missing there.
   */
  files: GrepFileCount[];
  /** Indexed files that were searched. */
  searchedFiles: number;
  /** Files and folders the indexer skipped (ignored, excluded, binary, too large); they cannot be searched. */
  skippedPaths: number;
  /** Files whose indexing failed; they cannot be searched. */
  failedFiles: number;
}
