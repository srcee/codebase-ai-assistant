import { globToRegex } from './glob-to-regex';

const matches = (glob: string, path: string): boolean =>
  new RegExp(globToRegex(glob)).test(path);

describe('globToRegex', () => {
  it.each([
    ['src/**/*.ts', 'src/a.ts', true],
    ['src/**/*.ts', 'src/deep/er/a.ts', true],
    ['src/**/*.ts', 'lib/a.ts', false],
    ['src/*.ts', 'src/a.ts', true],
    ['src/*.ts', 'src/deep/a.ts', false],
    ['**/i18n/*.json', 'frontend/src/i18n/de.json', true],
    ['**/i18n/*.json', 'i18n/en.json', true],
    ['**/i18n/*.json', 'frontend/i18n/nested/en.json', false],
    ['a?.ts', 'ab.ts', true],
    ['a?.ts', 'a/.ts', false],
    ['src/**', 'src/a/b.ts', true],
    ['./src/*.ts', 'src/a.ts', true],
    ['/src/*.ts', 'src/a.ts', true],
  ])('%s against %s is %s', (glob, path, expected) => {
    expect(matches(glob, path)).toBe(expected);
  });

  it('matches the file name at any depth when the glob has no slash', () => {
    expect(matches('*.json', 'package.json')).toBe(true);
    expect(matches('*.json', 'frontend/src/i18n/en.json')).toBe(true);
    expect(matches('en.json', 'frontend/en.json')).toBe(true);
    expect(matches('en.json', 'frontend/men.json')).toBe(false);
  });

  it('treats the other regular expression characters literally', () => {
    expect(matches('src/a+b(1).{ts}', 'src/a+b(1).{ts}')).toBe(true);
    expect(matches('src/a.ts', 'src/aXts')).toBe(false);
    expect(matches('src/[a].ts', 'src/a.ts')).toBe(false);
  });
});
