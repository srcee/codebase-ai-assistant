import { sql, type SQL } from 'drizzle-orm';
import type { GrepMode } from '@codebase-ai/contracts';
import { escapeRegexLiteral } from './escape-regex-literal';

export interface LineMatcher {
  /** Predicate on a single line, written as `lines.line_text`. */
  line: SQL;
  /**
   * A cheaper predicate on a whole chunk that every matching chunk satisfies, so most chunks are
   * skipped before they are split into lines. Undefined when no such predicate exists, as for a regex.
   */
  chunk?: SQL;
}

const WORD_EDGE = '[^[:alnum:]_]';
const WORD_CHAR = /[\p{L}\p{N}_]/u;

/** A word boundary only makes sense next to a word character: `::` has no word to border. */
const edgeBefore = (pattern: string): string =>
  WORD_CHAR.test(pattern[0]) ? `(^|${WORD_EDGE})` : '';
const edgeAfter = (pattern: string): string =>
  WORD_CHAR.test(pattern[pattern.length - 1]) ? `($|${WORD_EDGE})` : '';

/** Every user value is a bound parameter, so a pattern cannot change the statement. */
export function buildLineMatcher(
  pattern: string,
  mode: GrepMode,
  caseSensitive: boolean,
  chunkContent: SQL,
): LineMatcher {
  const text = sql`lines.line_text`;
  if (mode === 'regex') {
    const operator = caseSensitive ? sql`~` : sql`~*`;
    return { line: sql`${text} ${operator} ${pattern}::text` };
  }

  const contains = (haystack: SQL): SQL =>
    caseSensitive
      ? sql`strpos(${haystack}, ${pattern}::text) > 0`
      : sql`strpos(lower(${haystack}), lower(${pattern}::text)) > 0`;

  if (mode === 'exact') {
    return { line: contains(text), chunk: contains(chunkContent) };
  }
  const whole = `${edgeBefore(pattern)}${escapeRegexLiteral(pattern)}${edgeAfter(pattern)}`;
  const operator = caseSensitive ? sql`~` : sql`~*`;
  return {
    line: sql`${text} ${operator} ${whole}::text`,
    chunk: contains(chunkContent),
  };
}
