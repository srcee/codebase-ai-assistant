import { execFile, type ChildProcess } from 'node:child_process';

/** Stops the child and everything it started: a process group on POSIX, taskkill /T on Windows. */
export function killProcessTree(child: ChildProcess): void {
  const pid = child.pid;
  if (pid === undefined) return;
  if (process.platform === 'win32') {
    execFile(
      'taskkill',
      ['/pid', String(pid), '/T', '/F'],
      {
        windowsHide: true,
      },
      () => undefined,
    );
    return;
  }
  try {
    process.kill(-pid, 'SIGKILL');
  } catch {
    child.kill('SIGKILL');
  }
}
