import { randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** A socket path that is unused and valid on this platform (a named pipe on Windows). */
export function uniqueSocketPath(prefix = 'caa'): string {
  const name = `${prefix}-${randomBytes(6).toString('hex')}`;
  return process.platform === 'win32'
    ? `\\\\.\\pipe\\${name}`
    : join(tmpdir(), `${name}.sock`);
}
