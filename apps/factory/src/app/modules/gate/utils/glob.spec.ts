import { matchProtectedPaths, globToRegExp } from './glob';

describe('matchProtectedPaths', () => {
  const paths = [
    '.github/workflows/ci.yml',
    'docker/Dockerfile',
    'src/app/main.ts',
    'src/app/nested/deep/file.ts',
    'package-lock.json',
    'apps/web/package-lock.json',
    'README.md',
  ];

  it('matches a directory glob with ** at any depth below it', () => {
    expect(matchProtectedPaths(paths, ['.github/**'])).toEqual([
      '.github/workflows/ci.yml',
    ]);
    expect(matchProtectedPaths(paths, ['src/**'])).toEqual([
      'src/app/main.ts',
      'src/app/nested/deep/file.ts',
    ]);
  });

  it('keeps * inside one path segment', () => {
    expect(matchProtectedPaths(paths, ['src/*'])).toEqual([]);
    expect(matchProtectedPaths(paths, ['src/app/*.ts'])).toEqual([
      'src/app/main.ts',
    ]);
  });

  it('matches a bare file name at any depth, like gitignore', () => {
    expect(matchProtectedPaths(paths, ['package-lock.json'])).toEqual([
      'package-lock.json',
      'apps/web/package-lock.json',
    ]);
  });

  it('matches a trailing-slash directory and a ** prefix', () => {
    expect(matchProtectedPaths(paths, ['docker/'])).toEqual([
      'docker/Dockerfile',
    ]);
    expect(matchProtectedPaths(paths, ['**/Dockerfile'])).toEqual([
      'docker/Dockerfile',
    ]);
  });

  it('treats regular expression characters literally', () => {
    expect(matchProtectedPaths(['a+b.ts', 'aab.ts'], ['a+b.ts'])).toEqual([
      'a+b.ts',
    ]);
    expect(matchProtectedPaths(['a(1).ts'], ['a(1).ts'])).toEqual(['a(1).ts']);
  });

  it('matches nothing without patterns and normalizes Windows separators', () => {
    expect(matchProtectedPaths(paths, [])).toEqual([]);
    expect(matchProtectedPaths(['docker\\Dockerfile'], ['docker/**'])).toEqual([
      'docker\\Dockerfile',
    ]);
  });

  it('anchors the pattern to the whole path', () => {
    expect(globToRegExp('src/app').test('src/app/main.ts')).toBe(false);
    expect(globToRegExp('?.ts').test('a.ts')).toBe(true);
    expect(globToRegExp('?.ts').test('ab.ts')).toBe(false);
  });
});
