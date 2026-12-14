import type { Dirent } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { Injectable } from '@nestjs/common';
import type { SourceKind } from '@codebase-ai/contracts';
import type { SkippedEntry } from '../types/discovery-entry';
import type { SkipReason } from '../types/skip-reason';
import type { WalkEntry } from '../types/walk-entry';
import { decodeUtf8 } from '../utils/decode-utf8';
import {
  createGitignoreLayer,
  type GitignoreLayer,
} from '../utils/gitignore-layers';
import { readRegularFile } from '../utils/read-regular-file';
import { ExclusionPolicyService } from './exclusion-policy.service';

const GITIGNORE_MAX_BYTES = 64 * 1024;

const byName = (a: Dirent, b: Dirent): number =>
  a.name < b.name ? -1 : a.name > b.name ? 1 : 0;

/** Walks a source root for code and document ingestion with the same exclusion rules. */
@Injectable()
export class DirectoryWalkerService {
  constructor(private readonly exclusions: ExclusionPolicyService) {}

  /**
   * Yields files in a stable order and a skipped entry for every excluded file, excluded directory, and link.
   * No link is ever followed; `rootUnreadable` is thrown when the root itself cannot be listed.
   */
  async *walk(
    rootPath: string,
    kind: SourceKind,
    rootUnreadable: () => Error,
  ): AsyncGenerator<WalkEntry> {
    yield* this.walkDirectory(
      rootPath,
      '',
      await gitInfoExclude(rootPath),
      kind,
      rootUnreadable,
    );
  }

  private async *walkDirectory(
    rootPath: string,
    relativeDir: string,
    parentLayers: readonly GitignoreLayer[],
    kind: SourceKind,
    rootUnreadable: () => Error,
  ): AsyncGenerator<WalkEntry> {
    const directory = absolute(rootPath, relativeDir);
    let entries: Dirent[];
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      if (!relativeDir) throw rootUnreadable();
      yield skipped(relativeDir, 'directory', 'unreadable');
      return;
    }
    entries.sort(byName);
    const layers = await withGitignore(
      directory,
      relativeDir,
      entries,
      parentLayers,
    );

    for (const entry of entries) {
      const relativePath = relativeDir
        ? `${relativeDir}/${entry.name}`
        : entry.name;

      if (entry.isSymbolicLink()) {
        yield skipped(relativePath, 'symlink', 'symlink');
      } else if (entry.isDirectory()) {
        const reason = this.exclusions.reasonToExclude(
          relativePath,
          true,
          layers,
          kind,
        );
        if (reason) yield skipped(relativePath, 'directory', reason);
        else {
          yield* this.walkDirectory(
            rootPath,
            relativePath,
            layers,
            kind,
            rootUnreadable,
          );
        }
      } else if (entry.isFile()) {
        const reason = this.exclusions.reasonToExclude(
          relativePath,
          false,
          layers,
          kind,
        );
        yield reason
          ? skipped(relativePath, 'file', reason)
          : {
              status: 'found',
              relativePath,
              absolutePath: absolute(rootPath, relativePath),
            };
      } else {
        yield skipped(relativePath, 'file', 'unreadable');
      }
    }
  }
}

/** .gitignore is a hint only; an unreadable or oversized one is ignored. */
async function withGitignore(
  directory: string,
  relativeDir: string,
  entries: readonly Dirent[],
  parentLayers: readonly GitignoreLayer[],
): Promise<readonly GitignoreLayer[]> {
  const gitignore = entries.find(
    (entry) => entry.name === '.gitignore' && entry.isFile(),
  );
  if (!gitignore) return parentLayers;
  return withIgnoreFile(
    join(directory, gitignore.name),
    relativeDir,
    parentLayers,
  );
}

/** git's per-repository ignore file, read only when `.git` and `.git/info` are real directories. */
async function gitInfoExclude(
  rootPath: string,
): Promise<readonly GitignoreLayer[]> {
  const info = join(rootPath, '.git', 'info');
  for (const directory of [join(rootPath, '.git'), info]) {
    const stats = await lstat(directory).catch(() => undefined);
    if (!stats?.isDirectory()) return [];
  }
  return withIgnoreFile(join(info, 'exclude'), '', []);
}

async function withIgnoreFile(
  path: string,
  base: string,
  parentLayers: readonly GitignoreLayer[],
): Promise<readonly GitignoreLayer[]> {
  const outcome = await readRegularFile(path, GITIGNORE_MAX_BYTES);
  const content =
    outcome.kind === 'read' ? decodeUtf8(outcome.bytes) : undefined;
  return content === undefined
    ? parentLayers
    : [...parentLayers, createGitignoreLayer(base, content)];
}

function absolute(rootPath: string, relativePath: string): string {
  return relativePath ? join(rootPath, ...relativePath.split('/')) : rootPath;
}

function skipped(
  relativePath: string,
  kind: SkippedEntry['kind'],
  reason: SkipReason,
): SkippedEntry {
  return { status: 'skipped', relativePath, kind, reason };
}
