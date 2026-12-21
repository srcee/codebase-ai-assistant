import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import { normalizeRepoConfig } from '../utils/normalize-repo-config';
import { GitService } from './git.service';
import { WorktreeService } from './worktree.service';

export type IntegrityViolation =
  | 'config_modified'
  | 'branch_refs_modified'
  | 'head_moved'
  | 'branch_rewritten';

export interface RepoSnapshot {
  configDigest: string;
  protectedRefs: string;
  branchHead: string;
}

export interface VerifyOptions {
  /** A conflict round rebases the branch, so its old head is no longer an ancestor. */
  branchMayBeRewritten?: boolean;
}

const digest = (text: string): string =>
  createHash('sha256').update(text).digest('hex');

/** Detects what code run for a job changed outside its own branch; the factory never pushes or fetches on trust of what it finds. */
@Injectable()
export class RepoIntegrityService {
  constructor(
    private readonly git: GitService,
    private readonly worktrees: WorktreeService,
  ) {}

  async snapshot(path: string, remoteUrl: string): Promise<RepoSnapshot> {
    const { repo } = this.worktrees.checkout(path);
    await normalizeRepoConfig(repo, remoteUrl);
    return this.read(repo, path);
  }

  /** Restores the clone's config, then lists what changed. Local branches other than `factory/*` must not move, and HEAD must stay on the job branch. */
  async verify(
    before: RepoSnapshot,
    path: string,
    remoteUrl: string,
    branch: string,
    options: VerifyOptions = {},
  ): Promise<IntegrityViolation[]> {
    const { repo } = this.worktrees.checkout(path);
    const violations: IntegrityViolation[] = [];
    const current = await this.read(repo, path).catch(() => null);
    if (!current || current.configDigest !== before.configDigest) {
      violations.push('config_modified');
    }
    await normalizeRepoConfig(repo, remoteUrl);
    const worktree = this.worktrees.checkout(path);
    if (!current || current.protectedRefs !== before.protectedRefs) {
      violations.push('branch_refs_modified');
      await this.restoreRefs(before.protectedRefs, current?.protectedRefs, {
        repo,
        path: worktree.path,
      });
    }
    const head = await this.git
      .run(['symbolic-ref', '--quiet', 'HEAD'], { worktree })
      .catch(() => '');
    if (head.trim() !== `refs/heads/${branch}`) {
      violations.push('head_moved');
      await this.git
        .run(['symbolic-ref', 'HEAD', `refs/heads/${branch}`], { worktree })
        .catch(() => undefined);
    }
    if (!options.branchMayBeRewritten && before.branchHead) {
      const descends = await this.git
        .run(
          [
            'merge-base',
            '--is-ancestor',
            before.branchHead,
            `refs/heads/${branch}`,
          ],
          {
            worktree,
          },
        )
        .then(() => true)
        .catch(() => false);
      if (!descends) violations.push('branch_rewritten');
    }
    return violations;
  }

  /** Puts back every ref the run moved, and removes the ones it added. */
  private async restoreRefs(
    expected: string,
    actual: string | undefined,
    worktree: { repo: string; path: string },
  ): Promise<void> {
    const parse = (text: string): Map<string, string> =>
      new Map(
        text
          .split('\n')
          .filter(Boolean)
          .map((line) => line.split(' ') as [string, string]),
      );
    const wanted = parse(expected);
    const found = parse(actual ?? '');
    for (const [ref, sha] of wanted) {
      if (found.get(ref) === sha) continue;
      await this.git
        .run(['update-ref', ref, sha], { worktree })
        .catch(() => undefined);
    }
    for (const ref of found.keys()) {
      if (wanted.has(ref)) continue;
      await this.git
        .run(['update-ref', '-d', ref], { worktree })
        .catch(() => undefined);
    }
  }

  private async read(repo: string, path: string): Promise<RepoSnapshot> {
    const config = await readFile(join(repo, '.git', 'config'), 'utf8').catch(
      () => '',
    );
    const worktree = { repo, path: this.worktrees.checkout(path).path };
    const refs = await this.git.run(
      ['for-each-ref', '--format=%(refname) %(objectname)'],
      { worktree },
    );
    // Sibling jobs move their own `factory/*` branches and fetches move remote-tracking refs; both are checked elsewhere.
    const protectedRefs = refs
      .split('\n')
      .filter(
        (line) =>
          line &&
          !line.startsWith('refs/heads/factory/') &&
          !line.startsWith('refs/remotes/'),
      )
      .sort()
      .join('\n');
    const branchHead = (
      await this.git
        .run(['rev-parse', '--verify', '--quiet', 'HEAD'], {
          worktree,
        })
        .catch(() => '')
    ).trim();
    return { configDigest: digest(config), protectedRefs, branchHead };
  }
}
