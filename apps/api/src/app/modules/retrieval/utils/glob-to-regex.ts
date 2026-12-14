import { escapeRegexLiteral } from './escape-regex-literal';

/**
 * Translates a path glob to an anchored PostgreSQL regular expression.
 * `*` and `?` stay inside a folder, `**` crosses folders, and a glob without `/` matches the file name at any depth.
 */
export function globToRegex(glob: string): string {
  const pattern = glob.replace(/^\.?\//, '');
  const anywhere = pattern.includes('/') ? '' : '(.*/)?';
  let regex = '';
  for (let index = 0; index < pattern.length; index++) {
    const char = pattern[index];
    if (char === '*' && pattern[index + 1] === '*') {
      const slash = pattern[index + 2] === '/';
      regex += slash ? '(.*/)?' : '.*';
      index += slash ? 2 : 1;
    } else if (char === '*') {
      regex += '[^/]*';
    } else if (char === '?') {
      regex += '[^/]';
    } else {
      regex += escapeRegexLiteral(char);
    }
  }
  return `^${anywhere}${regex}$`;
}
