import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type { RetrieveResponse } from '@codebase-ai/contracts';
import {
  FakeLoopbackServer,
  respondJson,
  urlWithCredentials,
} from '@codebase-ai/server-testing';
import {
  assertNotLeaked,
  CANARY_SECRET,
  CANARY_SHAREABLE_SOURCE,
  faker,
} from '@codebase-ai/shared-testing';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { start } from './start';

describe('start', () => {
  let stderr: jest.SpyInstance;
  let stdout: jest.SpyInstance;
  const stderrText = (): string =>
    stderr.mock.calls.map(([line]) => String(line)).join('');

  beforeEach(() => {
    stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    stdout = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
  });

  it.each([
    ['a remote host', 'http://example.com/api'],
    ['a private network address', 'http://192.168.1.20:3000'],
    ['credentials', urlWithCredentials('http://127.0.0.1:3000', CANARY_SECRET)],
  ])(
    'exits with a fixed message when CAA_API_URL has %s',
    async (_label, url) => {
      const exit = jest.fn();
      const transport = jest.fn();

      await start({ CAA_API_URL: url }, { transport, exit });

      expect(exit).toHaveBeenCalledWith(1);
      expect(transport).not.toHaveBeenCalled();
      expect(stderrText()).toMatch(
        /^codebase-ai MCP server: invalid configuration\. CAA_API_URL .+\.\n$/,
      );
      assertNotLeaked(stderrText(), CANARY_SECRET, url);
      expect(stdout).not.toHaveBeenCalled();
    },
  );

  describe('with a valid configuration', () => {
    let api: FakeLoopbackServer;
    let directory: string;

    beforeEach(async () => {
      api = await FakeLoopbackServer.start();
      directory = await mkdtemp(join(tmpdir(), 'caa-mcp-'));
    });

    afterEach(async () => {
      await api.stop();
      await rm(directory, { recursive: true, force: true });
    });

    it('serves tools that reach only the configured API and keep the token out of stderr', async () => {
      const tokenFile = join(directory, 'token');
      const token = faker.string.alphanumeric(43);
      await writeFile(tokenFile, token);
      const evidence: RetrieveResponse = {
        results: [
          {
            sourceId: faker.string.uuid(),
            sourceName: 'billing-api',
            sourceKind: 'code_repository',
            relativePath: 'src/invoice.ts',
            title: null,
            contentKind: 'code',
            locator: { kind: 'lines', startLine: 1, endLine: 2 },
            location: 'L1-L2',
            content: CANARY_SHAREABLE_SOURCE,
          },
        ],
        excludedSourceCount: 0,
      };
      api.on('POST', '/api/retrieve', (_req, res) =>
        respondJson(res, 200, evidence),
      );
      const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();

      await start(
        { CAA_API_URL: `${api.baseUrl}/api`, CAA_API_TOKEN_FILE: tokenFile },
        { transport: () => serverSide, exit: jest.fn() },
      );
      const client = new Client({ name: 'test', version: '0.0.0' });
      await client.connect(clientSide);
      const result = (await client.callTool({
        name: 'search',
        arguments: { query: 'invoice' },
      })) as CallToolResult;
      await client.close();

      expect(JSON.stringify(result)).toContain(CANARY_SHAREABLE_SOURCE);
      expect(api.requests.map((r) => `${r.method} ${r.path}`)).toEqual([
        'POST /api/retrieve',
      ]);
      expect(api.requests[0].headers.authorization).toBe(`Bearer ${token}`);
      assertNotLeaked(stderrText(), token, CANARY_SHAREABLE_SOURCE, 'invoice');
      expect(stderrText()).toContain('ready on stdio');
    });
  });
});
