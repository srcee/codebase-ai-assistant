import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { faker } from '@codebase-ai/shared-testing';
import { loadFactoryConfig } from '../../../config/factory-config';
import {
  git,
  makeTempDir,
  removeDir,
  TestRemote,
  writeRepoFile,
} from '../../../../testing/git-fixtures';
import { GitService } from './git.service';
import { ProjectLockService } from './project-lock.service';
import { WorktreeService } from './worktree.service';

describe('WorktreeService', () => {
  let root: string;
  let remote: TestRemote;
  let worktrees: WorktreeService;
  let gitService: GitService;
  const projectId = faker.string.uuid();
  const token = faker.string.alphanumeric(40);

  const request = (jobId: string, branch: string) => ({
    projectId,
    remoteUrl: remote.path,
    token,
    baseBranch: 'main',
    jobId,
    branch,
  });

  beforeEach(() => {
    root = makeTempDir();
    remote = new TestRemote(root, { 'src/app.ts': 'export {};\n' });
    const config = loadFactoryConfig({
      FACTORY_WORK_DIR: join(root, 'work'),
    });
    gitService = new GitService(config);
    worktrees = new WorktreeService(
      config,
      gitService,
      new ProjectLockService(),
    );
  });

  afterEach(() => removeDir(root));

  it('checks out a job branch from the fetched base branch', async () => {
    const { path, branch } = await worktrees.prepareJobWorktree(
      request('job-a', 'factory/1-first'),
    );

    expect(branch).toBe('factory/1-first');
    expect(readFileSync(join(path, 'src/app.ts'), 'utf8').trim()).toBe(
      'export {};',
    );
    expect(git(path, 'rev-parse', '--abbrev-ref', 'HEAD').trim()).toBe(
      'factory/1-first',
    );
  });

  it('never writes the host token into git config, remote URLs, or the worktree', async () => {
    const { path } = await worktrees.prepareJobWorktree(
      request('job-a', 'factory/1-first'),
    );
    const repo = worktrees.repoDir(projectId);

    const configs = [
      readFileSync(join(repo, '.git', 'config'), 'utf8'),
      git(repo, 'remote', '-v'),
      git(path, 'config', '--list', '--show-origin'),
    ].join('\n');

    expect(configs).not.toContain(token);
    expect(configs).toContain('remote');
    const askpassPath = await gitService.askpassScriptPath();
    const askpass = readFileSync(askpassPath, 'utf8');
    expect(askpass).not.toContain(token);
    expect(askpass).toContain('$FACTORY_GIT_TOKEN');
    // Code run for a job can write to the work directory, so the script must not live there.
    expect(askpassPath.startsWith(join(root, 'work'))).toBe(false);
  });

  it('gives each job its own isolated worktree', async () => {
    const first = await worktrees.prepareJobWorktree(
      request('job-a', 'factory/1-first'),
    );
    const second = await worktrees.prepareJobWorktree(
      request('job-b', 'factory/2-second'),
    );

    writeFileSync(join(first.path, 'only-first.txt'), 'x');

    expect(first.path).not.toBe(second.path);
    expect(existsSync(join(second.path, 'only-first.txt'))).toBe(false);
    expect(readdirSync(worktrees.worktreesDir(projectId)).sort()).toEqual([
      'job-job-a',
      'job-job-b',
    ]);
  });

  it('serializes concurrent clone operations on one project', async () => {
    const results = await Promise.all([
      worktrees.prepareJobWorktree(request('job-a', 'factory/1-first')),
      worktrees.prepareJobWorktree(request('job-b', 'factory/2-second')),
      worktrees.prepareJobWorktree(request('job-c', 'factory/3-third')),
    ]);

    expect(new Set(results.map((result) => result.path)).size).toBe(3);
    results.forEach((result) => expect(existsSync(result.path)).toBe(true));
  });

  it('picks up new commits on the base branch before each job', async () => {
    await worktrees.prepareJobWorktree(request('job-a', 'factory/1-first'));
    remote.commit({ 'later.txt': 'new' }, 'later');

    const second = await worktrees.prepareJobWorktree(
      request('job-b', 'factory/2-second'),
    );

    expect(readFileSync(join(second.path, 'later.txt'), 'utf8')).toBe('new');
  });

  it('reuses a branch name once the earlier worktree for it is still retained', async () => {
    const first = await worktrees.prepareJobWorktree(
      request('job-a', 'factory/1-first'),
    );
    const again = await worktrees.prepareJobWorktree(
      request('job-b', 'factory/1-first'),
    );

    expect(existsSync(first.path)).toBe(false);
    expect(existsSync(again.path)).toBe(true);
    expect(first.replaced).toEqual([]);
    expect(again.replaced.map((path) => basename(path))).toEqual([
      basename(first.path),
    ]);
  });

  it('removes a worktree and refuses paths outside the project worktrees', async () => {
    const { path } = await worktrees.prepareJobWorktree(
      request('job-a', 'factory/1-first'),
    );

    await worktrees.removeWorktree(projectId, path);

    expect(existsSync(path)).toBe(false);
    await expect(
      worktrees.removeWorktree(projectId, join(root, 'work')),
    ).rejects.toThrow('Invalid git path');
    await expect(
      worktrees.removeWorktree(projectId, join(path, '..', '..', 'repo')),
    ).rejects.toThrow('Invalid git path');
  });

  it('lists committed, modified, and untracked paths against the base branch', async () => {
    const { path } = await worktrees.prepareJobWorktree(
      request('job-a', 'factory/1-first'),
    );
    expect(await worktrees.changedPaths(path, 'main')).toEqual([]);

    writeRepoFile(path, 'committed.txt', 'a');
    git(path, 'add', '--all');
    git(path, 'commit', '-m', 'work');
    writeRepoFile(path, 'src/app.ts', 'changed');
    writeRepoFile(path, 'untracked/new.txt', 'b');

    expect((await worktrees.changedPaths(path, 'main')).sort()).toEqual([
      'committed.txt',
      'src/app.ts',
      'untracked/new.txt',
    ]);
  });

  it('refuses branch names git could read as options', async () => {
    await expect(
      worktrees.prepareJobWorktree(request('job-a', '--upload-pack=evil')),
    ).rejects.toThrow('Invalid git branch');
    await expect(
      worktrees.prepareJobWorktree({
        ...request('job-a', 'factory/1-first'),
        baseBranch: '-x',
      }),
    ).rejects.toThrow('Invalid git branch');
  });

  it('fails with a fixed message that carries no git output', async () => {
    const failure = await worktrees
      .prepareJobWorktree({
        ...request('job-a', 'factory/1-first'),
        remoteUrl: join(root, 'missing-remote'),
      })
      .catch((error: Error) => error);

    expect(failure).toMatchObject({ name: 'GitCommandError' });
    expect((failure as Error).message).toMatch(/^Git clone failed/);
    expect((failure as Error).message).not.toContain('missing-remote');
  });

  it('prepares a detached worktree of the base branch for verification', async () => {
    const path = await worktrees.prepareVerifyWorktree({
      projectId,
      remoteUrl: remote.path,
      token,
      baseBranch: 'main',
      name: 'verify-1',
    });

    expect(git(path, 'rev-parse', '--abbrev-ref', 'HEAD').trim()).toBe('HEAD');
    expect(existsSync(join(path, 'README.md'))).toBe(true);
  });
});
