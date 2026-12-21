import { existsSync } from 'node:fs';
import { mkdir, rm } from 'node:fs/promises';
import {
  basename,
  dirname,
  join,
  isAbsolute,
  relative,
  resolve,
} from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { InvalidGitRefError } from '../errors/invalid-git-ref.error';
import { assertSafeBranch } from '../utils/branch-name';
import { directorySize } from '../utils/directory-size';
import { normalizeRepoConfig } from '../utils/normalize-repo-config';
import { GitService } from './git.service';
import { ProjectLockService } from './project-lock.service';

const PROJECT_ID = /^[A-Za-z0-9-]{1,64}$/;

export interface CloneSource {
  projectId: string;
  remoteUrl: string;
  token: string;
  baseBranch: string;
}

export interface JobWorktreeRequest extends CloneSource {
  jobId: string;
  branch: string;
}

export interface VerifyWorktreeRequest extends CloneSource {
  name: string;
}

@Injectable()
export class WorktreeService {
  constructor(
    @Inject(FACTORY_CONFIG) private readonly config: FactoryConfig,
    private readonly git: GitService,
    private readonly locks: ProjectLockService,
  ) {}

  /** `replaced` lists retained worktrees of earlier jobs that had the same branch checked out. */
  async prepareJobWorktree(
    request: JobWorktreeRequest,
  ): Promise<{ path: string; branch: string; replaced: string[] }> {
    const branch = assertSafeBranch(request.branch);
    const base = assertSafeBranch(request.baseBranch);
    const path = this.worktreePath(request.projectId, `job-${request.jobId}`);
    let replaced: string[] = [];
    await this.locks.runExclusive(request.projectId, async () => {
      await this.syncClone(request, base);
      const repo = this.repoDir(request.projectId);
      replaced = await this.clearBranchAndPath(repo, branch, path);
      await this.git.run(
        [
          'worktree',
          'add',
          '--no-track',
          '-B',
          branch,
          path,
          `refs/remotes/origin/${base}`,
        ],
        { cwd: repo },
      );
    });
    return { path, branch, replaced };
  }

  async prepareVerifyWorktree(request: VerifyWorktreeRequest): Promise<string> {
    const base = assertSafeBranch(request.baseBranch);
    const path = this.worktreePath(request.projectId, request.name);
    await this.locks.runExclusive(request.projectId, async () => {
      await this.syncClone(request, base);
      const repo = this.repoDir(request.projectId);
      await this.clearBranchAndPath(repo, undefined, path);
      await this.git.run(
        ['worktree', 'add', '--detach', path, `refs/remotes/origin/${base}`],
        { cwd: repo },
      );
    });
    return path;
  }

  async removeWorktree(projectId: string, path: string): Promise<void> {
    const worktrees = this.worktreesDir(projectId);
    const target = resolve(path);
    const inside = relative(worktrees, target);
    if (!inside || inside.startsWith('..') || isAbsolute(inside)) {
      throw new InvalidGitRefError('path');
    }
    await this.locks.runExclusive(projectId, async () => {
      const repo = this.repoDir(projectId);
      if (existsSync(repo)) {
        await this.git
          .run(['worktree', 'remove', '--force', target], { cwd: repo })
          .catch(() => undefined);
      }
      await rm(target, { recursive: true, force: true });
      if (existsSync(repo)) {
        await this.git
          .run(['worktree', 'prune'], { cwd: repo })
          .catch(() => undefined);
      }
    });
  }

  /** Paths the worktree changes against the base branch, including uncommitted and untracked files. */
  async changedPaths(
    worktreePath: string,
    baseBranch: string,
  ): Promise<string[]> {
    const base = assertSafeBranch(baseBranch);
    const worktree = this.checkout(worktreePath);
    const mergeBase = (
      await this.git.run(
        ['merge-base', 'HEAD', `refs/remotes/origin/${base}`],
        {
          worktree,
        },
      )
    ).trim();
    const tracked = await this.git.run(
      [
        'diff',
        '--name-only',
        '-z',
        '--no-renames',
        '--no-ext-diff',
        mergeBase,
        '--',
      ],
      { worktree },
    );
    const untracked = await this.git.run(
      ['ls-files', '--others', '--exclude-standard', '-z'],
      { worktree },
    );
    return [
      ...new Set(
        [...tracked.split('\0'), ...untracked.split('\0')].filter(Boolean),
      ),
    ];
  }

  diskUsage(path: string): Promise<number> {
    return directorySize(path);
  }

  /** Fetches the remote under the project lock so the base branch is current. */
  async refreshBase(source: CloneSource): Promise<void> {
    const base = assertSafeBranch(source.baseBranch);
    await this.locks.runExclusive(source.projectId, () =>
      this.syncClone(source, base),
    );
  }

  /** The clone and worktree a git command should name explicitly, derived from the worktree path alone. */
  checkout(worktreePath: string): { repo: string; path: string } {
    const path = resolve(worktreePath);
    return { repo: join(dirname(dirname(path)), 'repo'), path };
  }

  repoDir(projectId: string): string {
    return join(this.projectDir(projectId), 'repo');
  }

  worktreesDir(projectId: string): string {
    return join(this.projectDir(projectId), 'worktrees');
  }

  private worktreePath(projectId: string, name: string): string {
    if (!/^[A-Za-z0-9-]{1,80}$/.test(name))
      throw new InvalidGitRefError('path');
    return join(this.worktreesDir(projectId), name);
  }

  private projectDir(projectId: string): string {
    if (!PROJECT_ID.test(projectId)) throw new InvalidGitRefError('path');
    return join(this.config.workDir, projectId);
  }

  private async syncClone(source: CloneSource, base: string): Promise<void> {
    const repo = this.repoDir(source.projectId);
    const options = { token: source.token };
    if (!existsSync(join(repo, '.git'))) {
      await mkdir(this.worktreesDir(source.projectId), { recursive: true });
      await rm(repo, { recursive: true, force: true });
      await this.git.run(
        [
          'clone',
          '--no-checkout',
          '--origin',
          'origin',
          '--',
          source.remoteUrl,
          repo,
        ],
        { cwd: this.projectDir(source.projectId), ...options },
      );
    } else {
      await mkdir(this.worktreesDir(source.projectId), { recursive: true });
    }
    await normalizeRepoConfig(repo, source.remoteUrl);
    await this.git.run(['fetch', '--prune', '--no-tags', 'origin'], {
      cwd: repo,
      ...options,
    });
    await this.git.run(
      [
        'rev-parse',
        '--verify',
        '--quiet',
        `refs/remotes/origin/${base}^{commit}`,
      ],
      { cwd: repo },
    );
  }

  private async clearBranchAndPath(
    repo: string,
    branch: string | undefined,
    path: string,
  ): Promise<string[]> {
    const replaced: string[] = [];
    if (branch) {
      const listing = await this.git.run(['worktree', 'list', '--porcelain'], {
        cwd: repo,
      });
      for (const block of listing.split(/\r?\n\r?\n/)) {
        const lines = block.split(/\r?\n/);
        const worktree = lines.find((line) => line.startsWith('worktree '));
        const checkedOut = lines.find((line) => line.startsWith('branch '));
        if (worktree && checkedOut === `branch refs/heads/${branch}`) {
          const replacedPath = worktree.slice(9);
          await this.git
            .run(['worktree', 'remove', '--force', replacedPath], {
              cwd: repo,
            })
            .catch(() => undefined);
          if (basename(replacedPath) !== basename(path)) {
            replaced.push(replacedPath);
          }
        }
      }
    }
    await rm(path, { recursive: true, force: true });
    await this.git.run(['worktree', 'prune'], { cwd: repo });
    return replaced;
  }
}
