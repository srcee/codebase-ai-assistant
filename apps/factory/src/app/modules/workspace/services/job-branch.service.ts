import { access } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import { InvalidGitRefError } from '../errors/invalid-git-ref.error';
import { assertSafeBranch } from '../utils/branch-name';
import { normalizeRepoConfig } from '../utils/normalize-repo-config';
import { GitService } from './git.service';
import { ProjectLockService } from './project-lock.service';
import { WorktreeService } from './worktree.service';

export interface BranchIdentity {
  name: string;
  email: string;
}

export interface DiffStats {
  files: number;
  additions: number;
  deletions: number;
}

export interface PushTarget {
  remoteUrl: string;
  token: string;
  branch: string;
}

const MERGE_BASE = (base: string) => `refs/remotes/origin/${base}`;

/** Git operations on a job branch. Every command names its git directories, so a rewritten `.git` file in the worktree changes nothing. */
@Injectable()
export class JobBranchService {
  constructor(
    private readonly git: GitService,
    private readonly worktrees: WorktreeService,
    private readonly locks: ProjectLockService,
  ) {}

  async headSha(path: string): Promise<string> {
    const worktree = this.worktrees.checkout(path);
    return (await this.git.run(['rev-parse', 'HEAD'], { worktree })).trim();
  }

  /** Commits everything the agent left behind; false when there was nothing to commit. */
  async commitAll(
    path: string,
    message: string,
    identity: BranchIdentity,
  ): Promise<boolean> {
    const worktree = this.worktrees.checkout(path);
    await this.git.run(['add', '--all'], { worktree });
    const status = await this.git.run(['status', '--porcelain'], { worktree });
    if (status.trim().length === 0) return false;
    await this.git.run(
      [
        '-c',
        `user.name=${identity.name}`,
        '-c',
        `user.email=${identity.email}`,
        'commit',
        '--no-verify',
        '--no-gpg-sign',
        '-m',
        message,
      ],
      { worktree },
    );
    return true;
  }

  async diffStats(path: string, baseBranch: string): Promise<DiffStats> {
    const worktree = this.worktrees.checkout(path);
    const base = await this.mergeBase(path, baseBranch);
    const output = await this.git.run(
      [
        'diff',
        '--numstat',
        '--no-renames',
        '--no-ext-diff',
        base,
        'HEAD',
        '--',
      ],
      { worktree },
    );
    const stats: DiffStats = { files: 0, additions: 0, deletions: 0 };
    for (const line of output.split('\n').filter(Boolean)) {
      const [added, deleted] = line.split('\t');
      stats.files += 1;
      // Binary files report "-".
      stats.additions += Number(added) || 0;
      stats.deletions += Number(deleted) || 0;
    }
    return stats;
  }

  /** The change against the base branch as a patch, cut at `maxBytes`. */
  async reviewDiff(
    path: string,
    baseBranch: string,
    maxBytes: number,
  ): Promise<{ text: string; truncated: boolean }> {
    const worktree = this.worktrees.checkout(path);
    const base = await this.mergeBase(path, baseBranch);
    const output = await this.git.run(
      [
        'diff',
        '--no-color',
        '--no-renames',
        '--no-ext-diff',
        '--no-textconv',
        base,
        'HEAD',
        '--',
      ],
      { worktree },
    );
    if (Buffer.byteLength(output) <= maxBytes) {
      return { text: output, truncated: false };
    }
    return {
      text: Buffer.from(output).subarray(0, maxBytes).toString('utf8'),
      truncated: true,
    };
  }

  /** Rebases onto the current base branch; a conflict is undone and reported so a builder round can resolve it. */
  async rebase(
    path: string,
    projectId: string,
    baseBranch: string,
    identity: BranchIdentity,
  ): Promise<'clean' | 'conflict'> {
    const base = assertSafeBranch(baseBranch);
    const worktree = this.worktrees.checkout(path);
    return this.locks.runExclusive(projectId, async () => {
      try {
        await this.git.run(
          [
            '-c',
            `user.name=${identity.name}`,
            '-c',
            `user.email=${identity.email}`,
            'rebase',
            MERGE_BASE(base),
          ],
          { worktree },
        );
        return 'clean' as const;
      } catch {
        await this.git
          .run(['rebase', '--abort'], { worktree })
          .catch(() => undefined);
        return 'conflict' as const;
      }
    });
  }

  /** True while the branch is based on the current base branch and no rebase is half done. */
  async isBasedOnBase(path: string, baseBranch: string): Promise<boolean> {
    const base = assertSafeBranch(baseBranch);
    const worktree = this.worktrees.checkout(path);
    try {
      await this.git.run(
        ['merge-base', '--is-ancestor', MERGE_BASE(base), 'HEAD'],
        { worktree },
      );
    } catch {
      return false;
    }
    return !(await this.rebaseInProgress(path));
  }

  async rebaseInProgress(path: string): Promise<boolean> {
    const worktree = this.worktrees.checkout(path);
    const gitDir = (
      await this.git.run(['rev-parse', '--git-dir'], { worktree })
    ).trim();
    for (const name of ['rebase-merge', 'rebase-apply']) {
      try {
        await access(join(gitDir, name));
        return true;
      } catch {
        // Not present.
      }
    }
    return false;
  }

  /** Pushes only a `factory/*` branch, to the repository's own URL, replacing only what the remote has now. */
  async push(path: string, target: PushTarget): Promise<string> {
    const branch = assertSafeBranch(target.branch);
    if (!branch.startsWith('factory/')) throw new InvalidGitRefError('branch');
    const worktree = this.worktrees.checkout(path);
    await normalizeRepoConfig(worktree.repo, target.remoteUrl);
    const listing = await this.git.run(
      ['ls-remote', target.remoteUrl, `refs/heads/${branch}`],
      { worktree, token: target.token },
    );
    const expected = listing.trim().split(/\s+/)[0] ?? '';
    await this.git.run(
      [
        'push',
        `--force-with-lease=refs/heads/${branch}:${expected}`,
        target.remoteUrl,
        `refs/heads/${branch}:refs/heads/${branch}`,
      ],
      { worktree, token: target.token },
    );
    return this.headSha(path);
  }

  private async mergeBase(path: string, baseBranch: string): Promise<string> {
    const base = assertSafeBranch(baseBranch);
    const worktree = this.worktrees.checkout(path);
    return (
      await this.git.run(['merge-base', 'HEAD', MERGE_BASE(base)], {
        worktree,
      })
    ).trim();
  }
}
