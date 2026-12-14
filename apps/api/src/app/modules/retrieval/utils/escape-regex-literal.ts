/** Escapes the characters that are special in a PostgreSQL regular expression. */
export function escapeRegexLiteral(text: string): string {
  return text.replace(/[\\^$.|?*+()[\]{}]/g, '\\$&');
}
