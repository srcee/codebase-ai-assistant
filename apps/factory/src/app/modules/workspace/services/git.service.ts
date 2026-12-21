import { execFile } from 'node:child_process';
import { chmod, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { GitCommandError } from '../errors/git-command.error';

const MAX_OUTPUT_BYTES = 16 * 1024 * 1024;
const NULL_DEVICE = process.platform === 'win32' ? 'NUL' : '/dev/null';

const ALLOWED_ENV = [
  'PATH',
  'HOME',
  'LANG',
  'LC_ALL',
  'SystemRoot',
  'TEMP',
  'TMP',
  'USERPROFILE',
] as const;

// Git asks for the username and password through the askpass script, which reads the token from the environment.
const ASKPASS_SCRIPT = `#!/bin/sh
case "$1" in
  Username*) printf '%s\\n' 'x-access-token' ;;
  *) printf '%s\\n' "$FACTORY_GIT_TOKEN" ;;
esac
`;

export interface GitRunOptions {
  cwd?: string;
  /** Host token for network commands; it only ever lives in the child's environment. */
  token?: string;
  /**
   * Run inside a job worktree. The git directories are named explicitly, so the `.git` file that code
   * in the worktree can rewrite is never followed.
   */
  worktree?: { repo: string; path: string };
}

@Injectable()
export class GitService {
  private askpassPath?: Promise<string>;

  constructor(@Inject(FACTORY_CONFIG) private readonly config: FactoryConfig) {}

  async run(args: string[], options: GitRunOptions = {}): Promise<string> {
    const env = await this.environment(options);
    const cwd = options.worktree?.path ?? options.cwd;
    return new Promise((resolve, reject) => {
      execFile(
        'git',
        [
          '-c',
          'credential.helper=',
          '-c',
          `core.hooksPath=${NULL_DEVICE}`,
          '-c',
          'core.fsmonitor=false',
          '-c',
          'core.untrackedCache=false',
          ...args,
        ],
        {
          cwd,
          env,
          encoding: 'utf8',
          maxBuffer: MAX_OUTPUT_BYTES,
          timeout: this.config.gitTimeoutMs,
          windowsHide: true,
        },
        (error, stdout) => {
          if (!error) {
            resolve(stdout);
            return;
          }
          const failure = error as NodeJS.ErrnoException & {
            killed?: boolean;
            code?: number | string;
          };
          reject(
            new GitCommandError(
              args[0],
              typeof failure.code === 'number' ? failure.code : null,
              failure.killed === true,
            ),
          );
        },
      );
    });
  }

  /** The askpass script lives outside the work directory, which code run for a job can write to. */
  askpassScriptPath(): Promise<string> {
    this.askpassPath ??= this.writeAskpass();
    return this.askpassPath;
  }

  private async environment(
    options: GitRunOptions,
  ): Promise<NodeJS.ProcessEnv> {
    const env: NodeJS.ProcessEnv = {
      GIT_TERMINAL_PROMPT: '0',
      GIT_CONFIG_NOSYSTEM: '1',
      GCM_INTERACTIVE: 'never',
      // Code run for a job can plant replace refs or grafts that hide its changes from diffs.
      GIT_NO_REPLACE_OBJECTS: '1',
      GIT_GRAFT_FILE: NULL_DEVICE,
    };
    for (const name of ALLOWED_ENV) {
      if (process.env[name] !== undefined) env[name] = process.env[name];
    }
    if (options.worktree) {
      const common = join(options.worktree.repo, '.git');
      env['GIT_COMMON_DIR'] = common;
      env['GIT_DIR'] = join(
        common,
        'worktrees',
        basename(options.worktree.path),
      );
      env['GIT_WORK_TREE'] = options.worktree.path;
    }
    if (options.token) {
      env['GIT_ASKPASS'] = await this.askpassScriptPath();
      env['FACTORY_GIT_TOKEN'] = options.token;
    }
    return env;
  }

  private async writeAskpass(): Promise<string> {
    const directory = await mkdtemp(join(tmpdir(), 'factory-askpass-'));
    const path = join(directory, 'askpass.sh');
    await writeFile(path, ASKPASS_SCRIPT, { mode: 0o700 });
    await chmod(path, 0o700);
    return path;
  }
}
