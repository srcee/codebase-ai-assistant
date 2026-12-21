import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ApiTokenFileError } from '../errors/api-token-file.error';

// 32 random bytes as base64url.
export const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

function read(path: string): string | undefined {
  let content: string;
  try {
    // Windows reports synthetic modes, so the permission check applies to POSIX only.
    if (process.platform !== 'win32' && (statSync(path).mode & 0o077) !== 0) {
      throw new ApiTokenFileError('permissions');
    }
    content = readFileSync(path, 'utf8');
  } catch (error) {
    if (error instanceof ApiTokenFileError) throw error;
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw new ApiTokenFileError('unreadable');
  }
  return content.trim();
}

function create(path: string): string {
  const token = randomBytes(32).toString('base64url');
  try {
    mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
    // wx: never overwrite a file another process created first.
    writeFileSync(path, `${token}\n`, { flag: 'wx', mode: 0o600 });
    return token;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
      const existing = read(path);
      if (existing !== undefined) return existing;
    }
    throw new ApiTokenFileError('unreadable');
  }
}

/** Reads the token stored in `path`, creating the file on first start; a malformed token is refused. */
export function loadTokenFile(path: string): string {
  const token = read(path) ?? create(path);
  if (!TOKEN_PATTERN.test(token)) throw new ApiTokenFileError('malformed');
  return token;
}
