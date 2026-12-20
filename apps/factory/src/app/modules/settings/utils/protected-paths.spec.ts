import { validateProtectedPaths } from './protected-paths';

describe('validateProtectedPaths', () => {
  it('accepts repository-relative globs', () => {
    expect(
      validateProtectedPaths(['.github/**', 'package-lock.json', 'docker/']),
    ).toEqual([]);
  });

  it.each([
    '/etc/passwd',
    '../outside',
    'a/../b',
    'C:\\x',
    '',
    ' ',
    'a\u0000b',
  ])('refuses %j', (pattern) => {
    expect(validateProtectedPaths([pattern])).toHaveLength(1);
  });
});
