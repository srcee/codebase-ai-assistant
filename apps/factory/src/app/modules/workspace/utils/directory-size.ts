import { lstat, opendir } from 'node:fs/promises';
import { join } from 'node:path';

/** Sums file sizes without following symlinks. */
export async function directorySize(path: string): Promise<number> {
  let total = 0;
  const pending = [path];
  while (pending.length > 0) {
    const current = pending.pop() as string;
    let directory;
    try {
      directory = await opendir(current);
    } catch {
      continue;
    }
    for await (const entry of directory) {
      const entryPath = join(current, entry.name);
      if (entry.isDirectory()) {
        pending.push(entryPath);
      } else {
        try {
          total += (await lstat(entryPath)).size;
        } catch {
          // Files can vanish while a build is running.
        }
      }
    }
  }
  return total;
}
