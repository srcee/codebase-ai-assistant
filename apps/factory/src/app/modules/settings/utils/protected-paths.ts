/** Protected paths are repository-relative globs: no absolute paths, no `..`, no control characters. */
export function validateProtectedPaths(patterns: string[]): string[] {
  const problems: string[] = [];
  for (const pattern of patterns) {
    if (
      pattern.trim().length === 0 ||
      pattern.length > 200 ||
      /[\p{Cc}]/u.test(pattern) ||
      pattern.startsWith('/') ||
      pattern.startsWith('\\') ||
      /^[A-Za-z]:/.test(pattern) ||
      pattern.split(/[\\/]/).includes('..')
    ) {
      problems.push(`invalid protected path "${pattern.slice(0, 60)}"`);
    }
  }
  return problems;
}
