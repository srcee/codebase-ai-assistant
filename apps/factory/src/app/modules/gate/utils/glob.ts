/** Translates a repository-relative glob (`*`, `**`, `?`) to an anchored regular expression. */
export function globToRegExp(glob: string): RegExp {
  const pattern = glob.replace(/\\/g, '/').replace(/^\.\//, '');
  let source = '';
  for (let index = 0; index < pattern.length; index += 1) {
    const char = pattern[index];
    if (char === '*') {
      if (pattern[index + 1] === '*') {
        const followedBySlash = pattern[index + 2] === '/';
        source += followedBySlash ? '(?:.*/)?' : '.*';
        index += followedBySlash ? 2 : 1;
      } else {
        source += '[^/]*';
      }
    } else if (char === '?') {
      source += '[^/]';
    } else {
      source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
  }
  return new RegExp(`^${source}$`);
}

/** A pattern without a slash also matches a path's last segment at any depth, like gitignore. */
function expand(glob: string): RegExp[] {
  const normalized = glob.replace(/\\/g, '/');
  const patterns = [globToRegExp(normalized)];
  if (!normalized.includes('/'))
    patterns.push(globToRegExp(`**/${normalized}`));
  if (normalized.endsWith('/')) patterns.push(globToRegExp(`${normalized}**`));
  return patterns;
}

/** Returns the paths that match at least one protected glob. */
export function matchProtectedPaths(
  paths: readonly string[],
  globs: readonly string[],
): string[] {
  const matchers = globs.flatMap(expand);
  return paths.filter((path) => {
    const normalized = path.replace(/\\/g, '/');
    return matchers.some((matcher) => matcher.test(normalized));
  });
}
