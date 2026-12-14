/** Fixed messages, so a rejected pattern is never echoed back. */
export const INVALID_PATTERN_MESSAGE =
  'The regular expression is not valid. Use PostgreSQL POSIX syntax, or mode exact or word for plain text.';

export const PATTERN_TOO_SLOW_MESSAGE =
  'The search took too long. Use a more specific pattern or narrow it with sources or pathGlob.';
