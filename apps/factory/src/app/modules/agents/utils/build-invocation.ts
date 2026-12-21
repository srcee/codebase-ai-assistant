import type { CommandInvocation } from '@codebase-ai/server-command-runner';

const SAFE_ARGUMENT = /^[A-Za-z0-9_@./:\\=,+()~ -]+$/;

/**
 * A runtime started by name. Windows cannot start `.cmd` launchers without a shell, so there the command
 * line is built from arguments that are checked to carry no shell syntax; the prompt always goes through stdin.
 */
export function buildInvocation(
  file: string,
  args: string[],
  platform: NodeJS.Platform = process.platform,
): CommandInvocation {
  if (platform !== 'win32') return { kind: 'exec', file, args };
  const quote = (value: string): string => {
    if (!SAFE_ARGUMENT.test(value)) throw new Error('unsafe argument');
    return /[ ()]/.test(value) ? `"${value}"` : value;
  };
  return { kind: 'shell', command: [file, ...args].map(quote).join(' ') };
}
