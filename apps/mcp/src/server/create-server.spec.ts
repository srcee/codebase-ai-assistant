import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type {
  RetrieveResponse,
  RetrieveScopesResponse,
} from '@codebase-ai/contracts';
import {
  assertNotLeaked,
  CANARY_LOCAL_SOURCE,
  CANARY_SHAREABLE_SOURCE,
  faker,
} from '@codebase-ai/shared-testing';
import { ToolError } from '../errors/tool-error';
import { createServer } from './create-server';

const source = (name: string) => ({
  id: faker.string.uuid(),
  name,
  kind: 'code_repository' as const,
});

const text = (result: CallToolResult): string =>
  result.content
    .map((part) => (part.type === 'text' ? part.text : ''))
    .join('');

describe('createServer', () => {
  const getScopes = jest.fn();
  const retrieve = jest.fn();
  let client: Client;
  let stderr: jest.SpyInstance;

  const scopes: RetrieveScopesResponse = {
    sources: [source('billing-api'), source('orders-api')],
    projects: [
      {
        id: faker.string.uuid(),
        name: 'Billing',
        shareableSourceCount: 1,
        excludedSourceCount: 1,
      },
    ],
  };
  const answer = (
    overrides: Partial<RetrieveResponse> = {},
  ): RetrieveResponse => ({
    results: [
      {
        sourceId: scopes.sources[0].id,
        sourceName: 'billing-api',
        sourceKind: 'code_repository',
        relativePath: 'src/invoice.ts',
        title: null,
        contentKind: 'code',
        locator: { kind: 'lines', startLine: 1, endLine: 4 },
        location: 'L1-L4',
        content: `const note = '${CANARY_SHAREABLE_SOURCE}';`,
      },
    ],
    excludedSourceCount: 0,
    ...overrides,
  });
  const call = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args }) as Promise<CallToolResult>;
  const logged = (): string =>
    stderr.mock.calls.map(([line]) => String(line)).join('');

  beforeEach(async () => {
    getScopes.mockReset().mockResolvedValue(scopes);
    retrieve.mockReset().mockResolvedValue(answer());
    stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createServer({ getScopes, retrieve }).connect(serverSide);
    client = new Client({ name: 'test-client', version: '0.0.0' });
    await client.connect(clientSide);
  });

  afterEach(async () => {
    await client.close();
  });

  it('offers exactly the two read-only tools', async () => {
    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'list_scopes',
      'search',
    ]);
    for (const tool of tools) {
      expect(tool.annotations?.readOnlyHint).toBe(true);
      expect(tool.inputSchema.type).toBe('object');
    }
    const search = tools.find((tool) => tool.name === 'search');
    expect(search?.inputSchema.required).toEqual(['query']);
    expect(Object.keys(search?.inputSchema.properties ?? {}).sort()).toEqual([
      'project',
      'query',
      'sources',
    ]);
  });

  describe('list_scopes', () => {
    it('returns the scopes as text and structured content', async () => {
      const result = await call('list_scopes');

      expect(text(result)).toContain('billing-api');
      expect(result.structuredContent).toEqual(scopes);
      expect(result.isError).toBeUndefined();
    });
  });

  describe('search', () => {
    it('searches every public source when no scope is given', async () => {
      const result = await call('search', { query: 'invoice' });

      expect(retrieve).toHaveBeenCalledWith({ query: 'invoice' });
      expect(getScopes).not.toHaveBeenCalled();
      expect(text(result)).toContain('path: src/invoice.ts');
      expect(text(result)).toContain('location: L1-L4');
      expect(text(result)).toContain(CANARY_SHAREABLE_SOURCE);
      expect(result.structuredContent).toEqual(answer());
    });

    it('resolves a project name to its id', async () => {
      await call('search', { query: 'invoice', project: 'billing' });

      expect(retrieve).toHaveBeenCalledWith({
        query: 'invoice',
        projectId: scopes.projects[0].id,
      });
    });

    it('resolves source names to ids', async () => {
      await call('search', {
        query: 'invoice',
        sources: ['Billing-API', scopes.sources[1].id],
      });

      expect(retrieve).toHaveBeenCalledWith({
        query: 'invoice',
        sourceIds: [scopes.sources[0].id, scopes.sources[1].id],
      });
    });

    it('reports a partial scope', async () => {
      retrieve.mockResolvedValue(answer({ excludedSourceCount: 2 }));

      const result = await call('search', { query: 'invoice' });

      expect(text(result)).toContain(
        'Partial scope: 2 requested sources were left out',
      );
      expect(result.structuredContent).toMatchObject({
        excludedSourceCount: 2,
      });
    });

    it('reports an unknown name without searching', async () => {
      const result = await call('search', { query: 'x', sources: ['nope'] });

      expect(result.isError).toBe(true);
      expect(text(result)).toContain('Call list_scopes');
      expect(retrieve).not.toHaveBeenCalled();
    });

    it('lists the candidates of an ambiguous name', async () => {
      const twin = source('billing-api');
      getScopes.mockResolvedValue({
        ...scopes,
        sources: [...scopes.sources, twin],
      });

      const result = await call('search', {
        query: 'x',
        sources: ['billing-api'],
      });

      expect(result.isError).toBe(true);
      expect(text(result)).toContain('ambiguous');
      expect(text(result)).toContain(twin.id);
      expect(text(result)).toContain(scopes.sources[0].id);
    });

    it('rejects a project and sources together', async () => {
      const result = await call('search', {
        query: 'x',
        project: 'Billing',
        sources: ['billing-api'],
      });

      expect(result.isError).toBe(true);
      expect(text(result)).toContain('either project or sources');
      expect(retrieve).not.toHaveBeenCalled();
    });

    it.each([
      ['an empty query', { query: '  ' }],
      ['no query', {}],
      ['more than 20 sources', { query: 'x', sources: Array(21).fill('a') }],
      ['a query of the wrong type', { query: 5 }],
    ])('rejects %s', async (_label, args) => {
      const outcome = await call('search', args).catch(
        (error: unknown) => error,
      );

      const failed =
        outcome instanceof Error ||
        (outcome as CallToolResult).isError === true;
      expect(failed).toBe(true);
      expect(retrieve).not.toHaveBeenCalled();
    });

    it('turns an API failure into a tool error with its message', async () => {
      retrieve.mockRejectedValue(new ToolError('Sharing is disabled.'));

      const result = await call('search', { query: 'x' });

      expect(result.isError).toBe(true);
      expect(text(result)).toBe('Sharing is disabled.');
    });

    it('hides the details of an unexpected failure', async () => {
      retrieve.mockRejectedValue(new Error(`boom ${CANARY_LOCAL_SOURCE}`));

      const result = await call('search', { query: 'x' });

      expect(result.isError).toBe(true);
      expect(text(result)).toBe('The tool failed unexpectedly.');
      assertNotLeaked([result, logged()], CANARY_LOCAL_SOURCE);
    });
  });

  describe('logs', () => {
    it('hold the tool, status, duration, and counts, and nothing else', async () => {
      const query = `secret question ${faker.string.alphanumeric(8)}`;

      await call('search', { query, sources: ['billing-api'] });
      await call('list_scopes');
      await call('search', { query, sources: ['nope'] });

      const lines = logged().trim().split('\n');
      expect(lines).toEqual([
        expect.stringMatching(
          /^tool=search status=ok duration=\d+ms results=1 excluded=0$/,
        ),
        expect.stringMatching(
          /^tool=list_scopes status=ok duration=\d+ms sources=2 projects=1$/,
        ),
        expect.stringMatching(/^tool=search status=error duration=\d+ms$/),
      ]);
      assertNotLeaked(logged(), query, CANARY_SHAREABLE_SOURCE, 'billing-api');
    });

    it('write nothing to stdout', async () => {
      const stdout = jest
        .spyOn(process.stdout, 'write')
        .mockImplementation(() => true);

      await call('search', { query: 'invoice' });

      expect(stdout).not.toHaveBeenCalled();
    });
  });
});
