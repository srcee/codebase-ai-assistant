import { lstat, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { InvalidGitRefError } from '../errors/invalid-git-ref.error';

/** Git reads backslashes and quotes in config values as escapes, which matters for Windows paths. */
const configValue = (value: string): string =>
  `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** Everything a clone needs; anything else in the file, such as a rewritten remote or a filter, is dropped. */
export function repoConfigText(remoteUrl: string): string {
  const windows = process.platform === 'win32';
  const lines = [
    '[core]',
    '\trepositoryformatversion = 0',
    `\tfilemode = ${windows ? 'false' : 'true'}`,
    '\tbare = false',
    '\tlogallrefupdates = true',
    ...(windows ? ['\tsymlinks = false', '\tignorecase = true'] : []),
    '[remote "origin"]',
    `\turl = ${configValue(remoteUrl)}`,
    '\tfetch = +refs/heads/*:refs/remotes/origin/*',
    '',
  ];
  return lines.join('\n');
}

/**
 * Code run for a job shares the clone's `.git`, so its config is rewritten from scratch before the factory
 * runs any command that carries a credential. The file is removed first, so a link left in its place is never followed.
 */
export async function normalizeRepoConfig(
  repoDir: string,
  remoteUrl: string,
): Promise<void> {
  if (/[\r\n]/.test(remoteUrl)) throw new InvalidGitRefError('path');
  const gitDir = join(repoDir, '.git');
  const stat = await lstat(gitDir);
  if (!stat.isDirectory()) throw new InvalidGitRefError('path');
  await rm(join(gitDir, 'config'), { force: true });
  await rm(join(gitDir, 'config.worktree'), { force: true });
  await writeFile(join(gitDir, 'config'), repoConfigText(remoteUrl), {
    flag: 'wx',
  });
}
