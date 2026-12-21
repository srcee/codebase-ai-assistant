import { realpath } from 'node:fs/promises';
import { isAbsolute, relative } from 'node:path';

/** The real path of `cwd` when it lies inside the work root (symlinks resolved), otherwise null. */
export async function resolveWorkDirectory(
  workRoot: string,
  cwd: string,
): Promise<string | null> {
  try {
    const [root, real] = await Promise.all([realpath(workRoot), realpath(cwd)]);
    const path = relative(root, real);
    if (path.startsWith('..') || isAbsolute(path)) return null;
    return real;
  } catch {
    return null;
  }
}
