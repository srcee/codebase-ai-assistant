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
  | 'head_moved';

export interface RepoSnapshot {
  configDigest: string;
  protectedRefs: string;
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
  ): Promise<IntegrityViolation[]> {
    const { repo } = this.worktrees.checkout(path);
    const violations: IntegrityViolation[] = [];
    const current = await this.read(repo, path).catch(() => null);
    if (!current || current.configDigest !== before.configDigest) {
      violations.push('config_modified');
    }
    await normalizeRepoConfig(repo, remoteUrl);
    if (!current || current.protectedRefs !== before.protectedRefs) {
      violations.push('branch_refs_modified');
    }
    const head = await this.git
      .run(['symbolic-ref', '--quiet', 'HEAD'], {
        worktree: { repo, path: this.worktrees.checkout(path).path },
      })
      .catch(() => '');
    if (head.trim() !== `refs/heads/${branch}`) violations.push('head_moved');
    return violations;
  }

  private async read(repo: string, path: string): Promise<RepoSnapshot> {
    const config = await readFile(join(repo, '.git', 'config'), 'utf8').catch(
      () => '',
    );
    const refs = await this.git.run(
      ['for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads/'],
      { worktree: { repo, path: this.worktrees.checkout(path).path } },
    );
    const protectedRefs = refs
      .split('\n')
      .filter((line) => line && !line.startsWith('refs/heads/factory/'))
      .sort()
      .join('\n');
    return { configDigest: digest(config), protectedRefs };
  }
}
