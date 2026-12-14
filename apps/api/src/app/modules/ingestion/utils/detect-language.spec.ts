import { detectLanguage, fileExtension } from './detect-language';

describe('detectLanguage', () => {
  it.each([
    ['src/a.ts', 'typescript'],
    ['src/view.TSX', 'typescript'],
    ['types/a.d.ts', 'typescript'],
    ['a.js', 'javascript'],
    ['a.jsx', 'javascript'],
    ['a.mjs', 'javascript'],
    ['a.cjs', 'javascript'],
    ['package.json', 'json'],
    ['docs/README.md', 'markdown'],
    ['app/main.py', 'python'],
    ['cmd/server.go', 'go'],
    ['src/Main.java', 'java'],
    ['src/lib.rs', 'rust'],
    ['src/Program.cs', 'csharp'],
    ['include/a.hpp', 'cpp'],
    ['scripts/run.SH', 'shell'],
    ['styles/app.scss', 'css'],
    ['Dockerfile', 'dockerfile'],
    ['docker/DOCKERFILE', 'dockerfile'],
    ['api.dockerfile', 'dockerfile'],
    ['Makefile', 'makefile'],
    ['build/GNUmakefile', 'makefile'],
    ['config.yaml', 'yaml'],
    ['.github/workflows/ci.YML', 'yaml'],
    ['settings.toml', 'toml'],
    ['nginx.conf', 'ini'],
    ['.editorconfig', 'ini'],
    ['sonar-project.properties', 'properties'],
    ['pom.xml', 'xml'],
    ['notes.txt', 'text'],
  ])('maps %s to %s', (path, language) => {
    expect(detectLanguage(path)).toBe(language);
  });

  it.each([
    'Makefile.bak',
    '.gitignore',
    '.prettierrc',
    'CODEOWNERS',
    '.husky/pre-commit',
    'requests/get-user.bru',
    'app.env',
  ])('falls back to text for %s', (path) => {
    expect(detectLanguage(path)).toBe('text');
  });

  it('lower-cases the extension', () => {
    expect(fileExtension('a/B.MD')).toBe('.md');
  });
});
