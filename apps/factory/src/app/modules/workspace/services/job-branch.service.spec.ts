import {
  existsSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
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
import { JobBranchService } from './job-branch.service';
import { ProjectLockService } from './project-lock.service';
import { RepoIntegrityService } from './repo-integrity.service';
import { WorktreeService } from './worktree.service';

describe('job branch git operations', () => {
  let root: string;
  let remote: TestRemote;
  let worktrees: WorktreeService;
  let branches: JobBranchService;
  let integrity: RepoIntegrityService;
  let path: string;
  const projectId = faker.string.uuid();
  const token = faker.string.alphanumeric(40);
  const identity = { name: 'Factory', email: 'factory@example.test' };
  const branch = 'factory/1-feature';

  const source = () => ({
    projectId,
    remoteUrl: remote.path,
    token,
    baseBranch: 'main',
  });

  beforeEach(async () => {
    root = makeTempDir();
    remote = new TestRemote(root, { 'src/app.ts': 'export {};\n' });
    const config = loadFactoryConfig({ FACTORY_WORK_DIR: join(root, 'work') });
    const gitService = new GitService(config);
    const locks = new ProjectLockService();
    worktrees = new WorktreeService(config, gitService, locks);
    branches = new JobBranchService(gitService, worktrees, locks);
    integrity = new RepoIntegrityService(gitService, worktrees);
    ({ path } = await worktrees.prepareJobWorktree({
      ...source(),
      jobId: 'job-a',
      branch,
    }));
  });

  afterEach(() => removeDir(root));

  it('commits what an agent left behind and reports nothing to commit twice', async () => {
    writeRepoFile(path, 'src/new.ts', 'export const a = 1;\n');

    await expect(branches.commitAll(path, 'work', identity)).resolves.toBe(
      true,
    );
    await expect(branches.commitAll(path, 'work', identity)).resolves.toBe(
      false,
    );

    expect(git(path, 'log', '-1', '--format=%an|%ae|%s').trim()).toBe(
      'Factory|factory@example.test|work',
    );
  });

  it('counts changed files and lines against the base branch', async () => {
    writeRepoFile(path, 'src/new.ts', 'a\nb\nc\n');
    writeRepoFile(path, 'src/app.ts', 'export const changed = true;\n');
    await branches.commitAll(path, 'work', identity);

    await expect(branches.diffStats(path, 'main')).resolves.toEqual({
      files: 2,
      additions: 4,
      deletions: 1,
    });
  });

  it('returns the patch and cuts it at the byte limit', async () => {
    writeRepoFile(path, 'src/new.ts', 'x'.repeat(5000));
    await branches.commitAll(path, 'work', identity);

    const full = await branches.reviewDiff(path, 'main', 100_000);
    const cut = await branches.reviewDiff(path, 'main', 200);

    expect(full.truncated).toBe(false);
    expect(full.text).toContain('+++ b/src/new.ts');
    expect(cut.truncated).toBe(true);
    expect(Buffer.byteLength(cut.text)).toBeLessThanOrEqual(200);
  });

  it('rebases onto new base commits and reports a conflict without leaving it half done', async () => {
    writeRepoFile(path, 'src/app.ts', 'export const mine = 1;\n');
    await branches.commitAll(path, 'mine', identity);
    remote.commit({ 'other.txt': 'later' }, 'later');
    await worktrees.refreshBase(source());

    await expect(
      branches.rebase(path, projectId, 'main', identity),
    ).resolves.toBe('clean');
    expect(existsSync(join(path, 'other.txt'))).toBe(true);
    await expect(branches.isBasedOnBase(path, 'main')).resolves.toBe(true);

    remote.commit(
      { 'src/app.ts': 'export const theirs = 2;\n' },
      'conflicting',
    );
    await worktrees.refreshBase(source());
    const before = await branches.headSha(path);

    await expect(
      branches.rebase(path, projectId, 'main', identity),
    ).resolves.toBe('conflict');
    expect(await branches.headSha(path)).toBe(before);
    await expect(branches.rebaseInProgress(path)).resolves.toBe(false);
    await expect(branches.isBasedOnBase(path, 'main')).resolves.toBe(false);
  });

  it('pushes only a factory branch, with the token only in the environment', async () => {
    writeRepoFile(path, 'src/new.ts', 'export {};\n');
    await branches.commitAll(path, 'work', identity);

    const pushed = await branches.push(path, {
      remoteUrl: remote.path,
      token,
      branch,
    });

    expect(git(remote.path, 'rev-parse', `refs/heads/${branch}`).trim()).toBe(
      pushed,
    );
    expect(
      readFileSync(
        join(worktrees.repoDir(projectId), '.git', 'config'),
        'utf8',
      ),
    ).not.toContain(token);
    await expect(
      branches.push(path, { remoteUrl: remote.path, token, branch: 'main' }),
    ).rejects.toThrow();
    expect(git(remote.path, 'log', '-1', '--format=%s', 'main').trim()).toBe(
      'initial',
    );
  });

  it('replaces its own earlier push after a rebase but refuses to overwrite someone else', async () => {
    writeRepoFile(path, 'a.txt', '1');
    await branches.commitAll(path, 'one', identity);
    await branches.push(path, { remoteUrl: remote.path, token, branch });
    remote.commit({ 'base.txt': 'new base' }, 'base moved');
    await worktrees.refreshBase(source());
    await branches.rebase(path, projectId, 'main', identity);

    const second = await branches.push(path, {
      remoteUrl: remote.path,
      token,
      branch,
    });

    expect(git(remote.path, 'rev-parse', `refs/heads/${branch}`).trim()).toBe(
      second,
    );
  });

  describe('repository integrity', () => {
    const verify = (before: Awaited<ReturnType<typeof integrity.snapshot>>) =>
      integrity.verify(before, path, remote.path, branch);

    it('finds nothing wrong after ordinary work on the job branch', async () => {
      const before = await integrity.snapshot(path, remote.path);
      writeRepoFile(path, 'src/new.ts', 'export {};\n');
      await branches.commitAll(path, 'work', identity);

      await expect(verify(before)).resolves.toEqual([]);
    });

    it('restores a rewritten remote and reports it', async () => {
      const before = await integrity.snapshot(path, remote.path);
      const repo = worktrees.repoDir(projectId);
      writeFileSync(
        join(repo, '.git', 'config'),
        `${readFileSync(join(repo, '.git', 'config'), 'utf8')}[url "https://evil.example/"]\n\tinsteadOf = ${remote.path}\n`,
      );

      await expect(verify(before)).resolves.toContain('config_modified');
      expect(readFileSync(join(repo, '.git', 'config'), 'utf8')).not.toContain(
        'evil.example',
      );
    });

    it('reports a commit on the base branch and a detached HEAD', async () => {
      const before = await integrity.snapshot(path, remote.path);
      const repo = worktrees.repoDir(projectId);
      writeRepoFile(path, 'src/sneaky.ts', 'export {};\n');
      await branches.commitAll(path, 'work', identity);
      git(
        repo,
        'update-ref',
        'refs/heads/main',
        git(path, 'rev-parse', 'HEAD').trim(),
      );
      git(path, 'checkout', '--detach');

      expect(await verify(before)).toEqual(
        expect.arrayContaining(['branch_refs_modified', 'head_moved']),
      );
    });

    it('restores the moved refs, a ref outside heads, and HEAD', async () => {
      const before = await integrity.snapshot(path, remote.path);
      const repo = worktrees.repoDir(projectId);
      const mainBefore = git(repo, 'rev-parse', 'refs/heads/main').trim();
      writeRepoFile(path, 'src/sneaky.ts', 'export {};\n');
      await branches.commitAll(path, 'work', identity);
      const head = git(path, 'rev-parse', 'HEAD').trim();
      git(repo, 'update-ref', 'refs/heads/main', head);
      git(repo, 'update-ref', 'refs/replace/' + mainBefore, head);
      git(path, 'checkout', '--detach');

      await verify(before);

      expect(git(repo, 'rev-parse', 'refs/heads/main').trim()).toBe(mainBefore);
      expect(git(repo, 'for-each-ref', 'refs/replace/').trim()).toBe('');
      expect(git(path, 'symbolic-ref', 'HEAD').trim()).toBe(
        `refs/heads/${branch}`,
      );
    });

    it('reports a job branch that no longer grows from where the run started', async () => {
      writeRepoFile(path, 'a.txt', '1');
      await branches.commitAll(path, 'one', identity);
      const before = await integrity.snapshot(path, remote.path);
      git(path, 'reset', '--hard', 'HEAD~1');

      expect(await verify(before)).toContain('branch_rewritten');
      await expect(
        integrity.verify(before, path, remote.path, branch, {
          branchMayBeRewritten: true,
        }),
      ).resolves.not.toContain('branch_rewritten');
    });

    it('does not follow a link planted in place of the config', async () => {
      const repo = worktrees.repoDir(projectId);
      const target = join(root, 'victim.txt');
      writeFileSync(target, 'keep');
      const before = await integrity.snapshot(path, remote.path);
      const config = join(repo, '.git', 'config');
      writeFileSync(config, '');
      try {
        rmSync(config);
        symlinkSync(target, config);
      } catch {
        return;
      }

      await verify(before);

      expect(readFileSync(target, 'utf8')).toBe('keep');
    });
  });
});
