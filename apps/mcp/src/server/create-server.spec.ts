import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import type {
  GrepResponse,
  RetrieveResponse,
  RetrieveScopesResponse,
} from '@codebase-ai/contracts';
import {
  assertNotLeaked,
  CANARY_LOCAL_SOURCE,
  CANARY_SHAREABLE_SOURCE,
  faker,
  grepFileCountFactory,
  grepMatchFactory,
  grepResponseFactory,
  retrievedEvidenceFactory,
  retrieveScopeProjectFactory,
  retrieveScopeSourceFactory,
} from '@codebase-ai/shared-testing';
import { ToolError } from '../errors/tool-error';
import { createServer } from './create-server';

const text = (result: CallToolResult): string =>
  result.content
    .map((part) => (part.type === 'text' ? part.text : ''))
    .join('');

describe('createServer', () => {
  const getScopes = jest.fn();
  const retrieve = jest.fn();
  const grep = jest.fn();
  let client: Client;
  let stderr: jest.SpyInstance;

  const billingApi = retrieveScopeSourceFactory.build({ name: 'billing-api' });
  const ordersApi = retrieveScopeSourceFactory.build({ name: 'orders-api' });
  const billing = retrieveScopeProjectFactory.build({
    name: 'Billing',
    sources: [billingApi, ordersApi],
  });
  const scopes: RetrieveScopesResponse = { projects: [billing] };
  const answer = (
    overrides: Partial<RetrieveResponse> = {},
  ): RetrieveResponse => ({
    results: [
      retrievedEvidenceFactory.build({
        projectId: billing.id,
        projectName: billing.name,
        sourceId: billingApi.id,
        sourceName: 'billing-api',
        relativePath: 'src/invoice.ts',
        locator: { kind: 'lines', startLine: 1, endLine: 4 },
        location: 'L1-L4',
        content: `const note = '${CANARY_SHAREABLE_SOURCE}';`,
      }),
    ],
    candidateCount: 1,
    truncated: false,
    ...overrides,
  });
  const call = (name: string, args: Record<string, unknown> = {}) =>
    client.callTool({ name, arguments: args }) as Promise<CallToolResult>;
  const logged = (): string =>
    stderr.mock.calls.map(([line]) => String(line)).join('');

  beforeEach(async () => {
    getScopes.mockReset().mockResolvedValue(scopes);
    retrieve.mockReset().mockResolvedValue(answer());
    grep.mockReset().mockResolvedValue(grepResponseFactory.build());
    stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await createServer({ getScopes, retrieve, grep }).connect(serverSide);
    client = new Client({ name: 'test-client', version: '0.0.0' });
    await client.connect(clientSide);
  });

  afterEach(async () => {
    await client.close();
  });

  it('offers exactly the three read-only tools', async () => {
    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'grep',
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
      'limit',
      'project',
      'query',
      'sources',
    ]);
    const grepTool = tools.find((tool) => tool.name === 'grep');
    expect(grepTool?.inputSchema.required).toEqual(['pattern']);
    expect(Object.keys(grepTool?.inputSchema.properties ?? {}).sort()).toEqual([
      'caseSensitive',
      'mode',
      'pathGlob',
      'pattern',
      'project',
      'sources',
    ]);
  });

  describe('list_scopes', () => {
    it('returns the scopes as text and structured content', async () => {
      const result = await call('list_scopes');

      expect(text(result)).toContain('Billing');
      expect(text(result)).toContain('billing-api');
      expect(result.structuredContent).toEqual(scopes);
      expect(result.isError).toBeUndefined();
    });
  });

  describe('search', () => {
    it('searches every public project when no scope is given', async () => {
      const result = await call('search', { query: 'invoice' });

      expect(retrieve).toHaveBeenCalledWith({ query: 'invoice' });
      expect(getScopes).not.toHaveBeenCalled();
      expect(text(result)).toContain('project: Billing');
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

    it('resolves source names to ids inside the project', async () => {
      await call('search', {
        query: 'invoice',
        project: 'Billing',
        sources: ['Billing-API', ordersApi.id],
      });

      expect(retrieve).toHaveBeenCalledWith({
        query: 'invoice',
        projectId: billing.id,
        sourceIds: [billingApi.id, ordersApi.id],
      });
    });

    it('asks for the project when sources are named without one', async () => {
      const result = await call('search', {
        query: 'x',
        sources: ['billing-api'],
      });

      expect(result.isError).toBe(true);
      expect(text(result)).toContain('Name the project');
      expect(retrieve).not.toHaveBeenCalled();
    });

    it('passes a limit on and says when the list is only a ranked part', async () => {
      retrieve.mockResolvedValue(
        answer({ candidateCount: 12, truncated: true }),
      );

      const result = await call('search', { query: 'invoice', limit: 5 });

      expect(retrieve).toHaveBeenCalledWith({ query: 'invoice', limit: 5 });
      expect(text(result)).toContain('Showing 1 of 12 ranked candidates');
      expect(text(result)).toContain('use grep');
      expect(result.structuredContent).toMatchObject({
        candidateCount: 12,
        truncated: true,
      });
    });

    it.each([0, 31, 2.5])('rejects the limit %s', async (limit) => {
      const outcome = await call('search', { query: 'x', limit }).catch(
        (error: unknown) => error,
      );

      const failed =
        outcome instanceof Error ||
        (outcome as CallToolResult).isError === true;
      expect(failed).toBe(true);
      expect(retrieve).not.toHaveBeenCalled();
    });

    it('reports an unknown name without searching', async () => {
      const result = await call('search', {
        query: 'x',
        project: 'Billing',
        sources: ['nope'],
      });

      expect(result.isError).toBe(true);
      expect(text(result)).toContain('Call list_scopes');
      expect(retrieve).not.toHaveBeenCalled();
    });

    it('lists the candidates of an ambiguous name', async () => {
      const twin = retrieveScopeSourceFactory.build({
        name: 'billing-api',
        kind: 'document_collection',
      });
      getScopes.mockResolvedValue({
        projects: [{ ...billing, sources: [billingApi, twin] }],
      });

      const result = await call('search', {
        query: 'x',
        project: 'Billing',
        sources: ['billing-api'],
      });

      expect(result.isError).toBe(true);
      expect(text(result)).toContain('ambiguous');
      expect(text(result)).toContain(twin.id);
      expect(text(result)).toContain(billingApi.id);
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

  describe('grep', () => {
    const hit = (): GrepResponse =>
      grepResponseFactory.build({
        matches: [
          grepMatchFactory.build({
            projectName: 'Billing',
            sourceName: 'billing-api',
            relativePath: 'src/invoice.ts',
            line: 12,
            text: `const note = '${CANARY_SHAREABLE_SOURCE}';`,
          }),
        ],
        totalHits: 1,
        fileCount: 1,
        files: [grepFileCountFactory.build({ hits: 1 })],
      });

    it('searches every public project with only the pattern when nothing else is given', async () => {
      const response = hit();
      grep.mockResolvedValue(response);

      const result = await call('grep', { pattern: 'invoice' });

      expect(grep).toHaveBeenCalledWith({ pattern: 'invoice' });
      expect(getScopes).not.toHaveBeenCalled();
      expect(text(result)).toContain('src/invoice.ts:12:');
      expect(text(result)).toContain(CANARY_SHAREABLE_SOURCE);
      expect(result.structuredContent).toEqual(response);
      expect(result.isError).toBeUndefined();
    });

    it('resolves names to ids and passes the options on', async () => {
      await call('grep', {
        pattern: 'a.b',
        mode: 'regex',
        caseSensitive: true,
        pathGlob: '**/*.json',
        project: 'billing',
        sources: ['Billing-API'],
      });

      expect(grep).toHaveBeenCalledWith({
        pattern: 'a.b',
        mode: 'regex',
        caseSensitive: true,
        pathGlob: '**/*.json',
        projectId: billing.id,
        sourceIds: [billingApi.id],
      });
    });

    it('asks for the project when sources are named without one', async () => {
      const result = await call('grep', { pattern: 'x', sources: ['a'] });

      expect(result.isError).toBe(true);
      expect(text(result)).toContain('Name the project');
      expect(grep).not.toHaveBeenCalled();
    });

    it.each([
      ['no pattern', {}],
      ['an empty pattern', { pattern: '' }],
      ['a pattern over 200 characters', { pattern: 'a'.repeat(201) }],
      ['an unknown mode', { pattern: 'x', mode: 'fuzzy' }],
      ['a case flag of the wrong type', { pattern: 'x', caseSensitive: 'yes' }],
    ])('rejects %s', async (_label, args) => {
      const outcome = await call('grep', args).catch((error: unknown) => error);

      const failed =
        outcome instanceof Error ||
        (outcome as CallToolResult).isError === true;
      expect(failed).toBe(true);
      expect(grep).not.toHaveBeenCalled();
    });

    it('turns an API failure into a tool error with its message', async () => {
      grep.mockRejectedValue(
        new ToolError('The regular expression is not valid.'),
      );

      const result = await call('grep', { pattern: '(', mode: 'regex' });

      expect(result.isError).toBe(true);
      expect(text(result)).toBe('The regular expression is not valid.');
    });

    it('logs the tool, status, duration, and counts, and nothing else', async () => {
      grep.mockResolvedValue(hit());
      const pattern = `secret pattern ${faker.string.alphanumeric(8)}`;

      await call('grep', { pattern });

      expect(logged().trim()).toMatch(
        /^tool=grep status=ok duration=\d+ms hits=1 files=1$/,
      );
      assertNotLeaked(logged(), pattern, CANARY_SHAREABLE_SOURCE);
    });
  });

  describe('logs', () => {
    it('hold the tool, status, duration, and counts, and nothing else', async () => {
      const query = `secret question ${faker.string.alphanumeric(8)}`;

      await call('search', {
        query,
        project: 'Billing',
        sources: ['billing-api'],
      });
      await call('list_scopes');
      await call('search', { query, project: 'nope' });

      const lines = logged().trim().split('\n');
      expect(lines).toEqual([
        expect.stringMatching(
          /^tool=search status=ok duration=\d+ms results=1$/,
        ),
        expect.stringMatching(
          /^tool=list_scopes status=ok duration=\d+ms projects=1 sources=2$/,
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
