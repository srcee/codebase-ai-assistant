import { lstat, readdir, realpath, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, join } from 'node:path';
import { Injectable } from '@nestjs/common';
import type {
  FolderEntry,
  FolderListingResponse,
  FolderRoot,
} from '@codebase-ai/contracts';
import { FolderRejectedError } from '../errors/folder-rejected.error';
import { folderRootId } from '../utils/folder-root-id';
import { isHiddenOrSecretFolder } from '../utils/is-hidden-or-secret-folder';
import { normalizeCanonicalPath } from '../utils/normalize-path';
import { relativeWithin } from '../utils/relative-within';
import { PathPolicyService } from './path-policy.service';

export const MAX_FOLDER_ENTRIES = 500;
const MAX_PATH_LENGTH = 4096;

interface CanonicalRoot extends FolderRoot {
  canonicalPath: string;
}

export interface ResolvedFolder {
  canonicalPath: string;
}

/** Lists folders below the allowed roots without revealing absolute paths or leaving a root. */
@Injectable()
export class FolderBrowserService {
  constructor(private readonly pathPolicy: PathPolicyService) {}

  async roots(): Promise<FolderRoot[]> {
    return (await this.canonicalRoots()).map(({ id, label }) => ({
      id,
      label,
    }));
  }

  /** Child folders only; symlinks, hidden, and secret-named folders are left out. */
  async list(rootId: string, path: string): Promise<FolderListingResponse> {
    const { canonicalPath } = await this.resolveFolder(rootId, path);
    let entries;
    try {
      entries = await readdir(canonicalPath, { withFileTypes: true });
    } catch {
      throw new FolderRejectedError();
    }
    const names = entries
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .filter((name) => !isHiddenOrSecretFolder(name))
      .sort((left, right) =>
        left.localeCompare(right, undefined, { sensitivity: 'base' }),
      );
    const shown = names.slice(0, MAX_FOLDER_ENTRIES);
    const folders: FolderEntry[] = await Promise.all(
      shown.map(async (name) => ({
        name,
        containsGit: await this.hasGitDirectory(join(canonicalPath, name)),
      })),
    );
    return {
      root: rootId,
      path: this.cleanSegments(path).join('/'),
      folders,
      truncated: names.length > shown.length,
    };
  }

  /** The real path of an existing folder under the root; every refusal is the same error. */
  async resolveFolder(rootId: string, path: string): Promise<ResolvedFolder> {
    const root = (await this.canonicalRoots()).find(
      (candidate) => candidate.id === rootId,
    );
    if (!root) throw new FolderRejectedError();
    const target = join(root.canonicalPath, ...this.cleanSegments(path));
    let canonicalPath: string;
    try {
      canonicalPath = normalizeCanonicalPath(await realpath(target));
      // realpath resolved every link, so a link out of the root fails here.
      if (relativeWithin(root.canonicalPath, canonicalPath) === null) {
        throw new FolderRejectedError();
      }
      if (!(await stat(canonicalPath)).isDirectory()) {
        throw new FolderRejectedError();
      }
    } catch {
      throw new FolderRejectedError();
    }
    return { canonicalPath };
  }

  /** Forward-slash segments without empty parts; traversal, hidden, secret, and odd names are refused. */
  private cleanSegments(path: string): string[] {
    if (path.length > MAX_PATH_LENGTH || path.includes('\\')) {
      throw new FolderRejectedError();
    }
    const segments = path.split('/').filter((segment) => segment !== '');
    for (const segment of segments) {
      if (
        segment === '..' ||
        segment.includes(':') ||
        // eslint-disable-next-line no-control-regex -- control characters are refused
        /[\u0000-\u001f]/.test(segment) ||
        isHiddenOrSecretFolder(segment)
      ) {
        throw new FolderRejectedError();
      }
    }
    return segments;
  }

  private async canonicalRoots(): Promise<CanonicalRoot[]> {
    const [repositories, documents] = await Promise.all([
      this.pathPolicy.canonicalRoots('code_repository'),
      this.pathPolicy.canonicalRoots('document_collection'),
    ]);
    const unique = [...new Set([...repositories, ...documents])];
    const home = await this.home();
    const taken = new Map<string, number>();
    return unique.map((canonicalPath) => {
      const base =
        canonicalPath === home ? 'Home' : basename(canonicalPath) || 'Root';
      const count = (taken.get(base) ?? 0) + 1;
      taken.set(base, count);
      return {
        id: folderRootId(canonicalPath),
        label: count === 1 ? base : `${base} (${count})`,
        canonicalPath,
      };
    });
  }

  private async home(): Promise<string | undefined> {
    try {
      return normalizeCanonicalPath(await realpath(homedir()));
    } catch {
      return undefined;
    }
  }

  private async hasGitDirectory(path: string): Promise<boolean> {
    try {
      // lstat so a symlinked .git is not followed.
      return (await lstat(join(path, '.git'))).isDirectory();
    } catch {
      return false;
    }
  }
}
