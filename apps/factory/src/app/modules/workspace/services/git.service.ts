import { execFile } from 'node:child_process';
import { chmod, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { GitCommandError } from '../errors/git-command.error';

const MAX_OUTPUT_BYTES = 16 * 1024 * 1024;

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
}

@Injectable()
export class GitService {
  private askpassPath?: string;

  constructor(@Inject(FACTORY_CONFIG) private readonly config: FactoryConfig) {}

  async run(args: string[], options: GitRunOptions = {}): Promise<string> {
    const env = await this.environment(options.token);
    return new Promise((resolve, reject) => {
      execFile(
        'git',
        ['-c', 'credential.helper=', '-c', 'core.hooksPath=', ...args],
        {
          cwd: options.cwd,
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

  private async environment(token?: string): Promise<NodeJS.ProcessEnv> {
    const env: NodeJS.ProcessEnv = {
      GIT_TERMINAL_PROMPT: '0',
      GIT_CONFIG_NOSYSTEM: '1',
      GCM_INTERACTIVE: 'never',
    };
    for (const name of ALLOWED_ENV) {
      if (process.env[name] !== undefined) env[name] = process.env[name];
    }
    if (token) {
      env['GIT_ASKPASS'] = await this.askpass();
      env['FACTORY_GIT_TOKEN'] = token;
    }
    return env;
  }

  private async askpass(): Promise<string> {
    if (!this.askpassPath) {
      await mkdir(this.config.workDir, { recursive: true });
      const path = join(this.config.workDir, 'git-askpass.sh');
      await writeFile(path, ASKPASS_SCRIPT, { mode: 0o700 });
      await chmod(path, 0o700);
      this.askpassPath = path;
    }
    return this.askpassPath;
  }
}
