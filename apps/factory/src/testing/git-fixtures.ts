import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

const GIT_IDENTITY = {
  GIT_AUTHOR_NAME: 'Factory Test',
  GIT_AUTHOR_EMAIL: 'factory@example.test',
  GIT_COMMITTER_NAME: 'Factory Test',
  GIT_COMMITTER_EMAIL: 'factory@example.test',
};

// A pre-commit hook runs the tests with GIT_INDEX_FILE and friends set for the outer repository.
const outerEnvironment = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')),
);

export function git(cwd: string, ...args: string[]): string {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: { ...outerEnvironment, ...GIT_IDENTITY },
  });
}

export function makeTempDir(prefix = 'factory-test-'): string {
  return mkdtempSync(join(tmpdir(), prefix));
}

export function removeDir(path: string): void {
  rmSync(path, { recursive: true, force: true, maxRetries: 3 });
}

export function writeRepoFile(
  root: string,
  path: string,
  content: string,
): void {
  const target = join(root, path);
  mkdirSync(dirname(target), { recursive: true });
  writeFileSync(target, content);
}

/** A local repository that stands in for the GitHub remote. */
export class TestRemote {
  readonly path: string;

  constructor(
    root: string,
    files: Record<string, string> = {},
    directory = 'remote',
  ) {
    this.path = join(root, directory);
    mkdirSync(this.path, { recursive: true });
    git(this.path, 'init', '--initial-branch=main');
    git(this.path, 'config', 'receive.denyCurrentBranch', 'ignore');
    this.commit({ 'README.md': '# test\n', ...files }, 'initial');
  }

  commit(files: Record<string, string>, message: string): void {
    for (const [path, content] of Object.entries(files)) {
      writeRepoFile(this.path, path, content);
    }
    git(this.path, 'add', '--all');
    git(this.path, 'commit', '-m', message);
  }
}
