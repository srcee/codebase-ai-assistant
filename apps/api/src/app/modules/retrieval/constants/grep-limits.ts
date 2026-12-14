export const GREP_PATTERN_MAX_CHARS = 200;
export const GREP_GLOB_MAX_CHARS = 200;
/** Hits returned in one response; `totalHits` still counts every hit. */
export const GREP_MAX_HITS = 500;
/** Files listed with their hit counts. */
export const GREP_MAX_FILES = 200;
/** A hit line is cut to this many characters. */
export const GREP_LINE_MAX_CHARS = 300;
/** A pattern that needs longer than this is cut off, so a hostile regex cannot hold the database. */
export const GREP_MAX_STATEMENT_MS = 10_000;
