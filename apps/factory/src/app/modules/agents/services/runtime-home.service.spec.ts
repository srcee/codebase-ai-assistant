import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loadFactoryConfig } from '../../../config/factory-config';
import { makeTempDir, removeDir } from '../../../../testing/git-fixtures';
import { RuntimeHomeService } from './runtime-home.service';

describe('RuntimeHomeService', () => {
  let root: string;
  beforeEach(() => {
    root = makeTempDir();
  });
  afterEach(() => removeDir(root));

  const service = (env: Record<string, string> = {}) =>
    new RuntimeHomeService(
      loadFactoryConfig({ FACTORY_WORK_DIR: join(root, 'work'), ...env }),
    );

  it('creates a different private directory per run under the work directory and removes it', async () => {
    const homes = service();

    const first = await homes.create('job-1', 2);
    const second = await homes.create('job-1', 2);

    expect(first).not.toBe(second);
    expect(
      first.startsWith(join(root, 'work', 'runtime-homes', 'job-1-2-')),
    ).toBe(true);
    if (process.platform !== 'win32') {
      expect(statSync(first).mode & 0o077).toBe(0);
    }
    await homes.remove(first);
    expect(() => statSync(first)).toThrow();
    await homes.remove(first);
  });

  it('points the MCP server at the loopback relay in the runner container and keeps the token in the home', async () => {
    const homes = service({ FACTORY_RUNNER: 'container' });
    const home = await homes.create('job-1', 1);

    const server = await homes.mcpServer(home, 'tok-123');

    expect(server).toEqual({
      command: 'node',
      args: ['/opt/mcp/main.js'],
      env: {
        CAA_API_URL: 'http://127.0.0.1:3000',
        CAA_API_TOKEN_FILE: join(home, 'retrieval-token'),
      },
    });
    expect(readFileSync(join(home, 'retrieval-token'), 'utf8').trim()).toBe(
      'tok-123',
    );
    if (process.platform !== 'win32') {
      expect(statSync(join(home, 'retrieval-token')).mode & 0o077).toBe(0);
    }
  });

  it('starts the built MCP file with the current node and the assistant URL in host mode', async () => {
    const homes = service({
      FACTORY_RUNNER: 'host',
      FACTORY_MCP_ENTRY: '/repo/dist/apps/mcp/main.js',
      ASSISTANT_API_URL: 'http://127.0.0.1:3005',
    });
    const home = await homes.create('job-1', 1);

    const server = await homes.mcpServer(home, 'tok');

    expect(server.command).toBe(process.execPath);
    expect(server.args).toEqual(['/repo/dist/apps/mcp/main.js']);
    expect(server.env['CAA_API_URL']).toBe('http://127.0.0.1:3005');
  });
});
