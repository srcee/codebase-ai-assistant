import { mkdir, rm, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { Inject, Injectable } from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import type { RuntimeMcpServer } from '../types/agent-runtime';

const TOKEN_FILE = 'retrieval-token';
const CONTAINER_API_URL = 'http://127.0.0.1:3000';

/** A private directory per runtime run, on the volume the runner shares; it is removed when the run ends. */
@Injectable()
export class RuntimeHomeService {
  constructor(@Inject(FACTORY_CONFIG) private readonly config: FactoryConfig) {}

  async create(jobId: string, round: number): Promise<string> {
    const home = join(
      this.config.workDir,
      'runtime-homes',
      `${jobId}-${round}-${randomBytes(4).toString('hex')}`,
    );
    await mkdir(home, { recursive: true, mode: 0o700 });
    return home;
  }

  async remove(home: string): Promise<void> {
    await rm(home, { recursive: true, force: true });
  }

  /** The MCP server entry for the runtime, with the retrieval token written where only this run reads it. */
  async mcpServer(home: string, token: string): Promise<RuntimeMcpServer> {
    const file = join(home, TOKEN_FILE);
    await writeFile(file, `${token}\n`, { mode: 0o600, flag: 'wx' });
    return {
      command: this.config.runnerMode === 'host' ? process.execPath : 'node',
      args: [this.config.mcpEntry],
      env: {
        CAA_API_URL:
          this.config.runnerMode === 'host'
            ? this.config.assistantApiUrl
            : CONTAINER_API_URL,
        CAA_API_TOKEN_FILE: file,
      },
    };
  }
}
