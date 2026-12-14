import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type {
  RetrieveResponse,
  RetrieveScopesResponse,
} from '@codebase-ai/contracts';
import { FakeLoopbackServer, respondJson } from '@codebase-ai/server-testing';
import {
  assertNotLeaked,
  CANARY_SECRET,
  faker,
  grepResponseFactory,
} from '@codebase-ai/shared-testing';
import { loadMcpConfig } from '../config/mcp-config';
import { ToolError } from '../errors/tool-error';
import { ApiClient } from './api-client';

const emptyScopes: RetrieveScopesResponse = { projects: [] };
const emptyResponse: RetrieveResponse = {
  results: [],
  candidateCount: 0,
  truncated: false,
};

async function failure(promise: Promise<unknown>): Promise<ToolError> {
  try {
    await promise;
  } catch (error) {
    return error as ToolError;
  }
  throw new Error('Expected the call to fail.');
}

describe('ApiClient', () => {
  let server: FakeLoopbackServer;
  let directory: string;

  const client = (env: Record<string, string> = {}, timeoutMs?: number) =>
    new ApiClient(
      loadMcpConfig({ CAA_API_URL: `${server.baseUrl}/api`, ...env }),
      timeoutMs,
    );

  beforeEach(async () => {
    server = await FakeLoopbackServer.start();
    directory = await mkdtemp(join(tmpdir(), 'caa-mcp-'));
  });

  afterEach(async () => {
    await server.stop();
    await rm(directory, { recursive: true, force: true });
  });

  it('reads the scopes under the configured path', async () => {
    server.on('GET', '/api/retrieve/scopes', (_req, res) =>
      respondJson(res, 200, emptyScopes),
    );

    await expect(client().getScopes()).resolves.toEqual(emptyScopes);
  });

  it('posts a retrieve request as JSON', async () => {
    const request = { query: faker.lorem.sentence() };
    server.on('POST', '/api/retrieve', (_req, res) =>
      respondJson(res, 200, emptyResponse),
    );

    await expect(client().retrieve(request)).resolves.toEqual(emptyResponse);

    const [recorded] = server.requestsTo('/api/retrieve');
    expect(recorded.body).toEqual(request);
    expect(recorded.headers['content-type']).toBe('application/json');
  });

  it('posts a grep request to its own route', async () => {
    const request = { pattern: 'needle', mode: 'word' as const };
    const response = grepResponseFactory.build();
    server.on('POST', '/api/retrieve/grep', (_req, res) =>
      respondJson(res, 200, response),
    );

    await expect(client().grep(request)).resolves.toEqual(response);

    expect(server.requestsTo('/api/retrieve/grep')[0].body).toEqual(request);
  });

  describe('token', () => {
    it('sends no Authorization header without a token file', async () => {
      server.on('GET', '/api/retrieve/scopes', (_req, res) =>
        respondJson(res, 200, emptyScopes),
      );

      await client().getScopes();

      expect(server.requests[0].headers.authorization).toBeUndefined();
    });

    it('sends the token as a bearer header and reads the file for each request', async () => {
      const file = join(directory, 'token');
      const first = faker.string.alphanumeric(43);
      const second = faker.string.alphanumeric(43);
      server.on('GET', '/api/retrieve/scopes', (_req, res) =>
        respondJson(res, 200, emptyScopes),
      );
      const api = client({ CAA_API_TOKEN_FILE: file });

      await writeFile(file, `${first}\n`);
      await api.getScopes();
      await writeFile(file, second);
      await api.getScopes();

      expect(server.requests.map((r) => r.headers.authorization)).toEqual([
        `Bearer ${first}`,
        `Bearer ${second}`,
      ]);
    });

    it.each([
      ['missing', undefined],
      ['empty', ''],
      ['not a token', 'two words'],
    ])('reports a token file that is %s', async (_label, content) => {
      const file = join(directory, 'token');
      if (content !== undefined) await writeFile(file, content);

      await expect(
        client({ CAA_API_TOKEN_FILE: file }).getScopes(),
      ).rejects.toThrow(ToolError);
      expect(server.requests).toHaveLength(0);
    });

    it('never puts the token or the file path in an error', async () => {
      const file = join(directory, 'token');
      await writeFile(file, CANARY_SECRET);
      server.on('GET', '/api/retrieve/scopes', (_req, res) =>
        respondJson(res, 401, { message: CANARY_SECRET }),
      );

      const error = await failure(
        client({ CAA_API_TOKEN_FILE: file }).getScopes(),
      );

      assertNotLeaked(error.message, CANARY_SECRET, file);
    });
  });

  describe('failures', () => {
    it.each([
      [401, /rejected the token/],
      [403, /not public/],
      [404, /EXTERNAL_DISCLOSURE_ENABLED=true/],
      [503, /not ready/],
      [500, /status 500/],
    ])('maps status %s to an actionable message', async (status, message) => {
      server.on('GET', '/api/retrieve/scopes', (_req, res) =>
        respondJson(res, status, { message: CANARY_SECRET }),
      );

      const error = await failure(client().getScopes());

      expect(error).toBeInstanceOf(ToolError);
      expect(error.message).toMatch(message);
      assertNotLeaked(error.message, CANARY_SECRET);
    });

    it('passes on the explanation of a 400', async () => {
      server.on('POST', '/api/retrieve/grep', (_req, res) =>
        respondJson(res, 400, {
          message: 'The regular expression is not valid.',
          statusCode: 400,
        }),
      );

      const error = await failure(client().grep({ pattern: '(' }));

      expect(error).toBeInstanceOf(ToolError);
      expect(error.message).toBe('The regular expression is not valid.');
    });

    it('falls back to a generic message for a 400 without one', async () => {
      server.on('POST', '/api/retrieve/grep', (_req, res) => {
        res.writeHead(400);
        res.end('not json');
      });

      const error = await failure(client().grep({ pattern: '(' }));

      expect(error.message).toMatch(/status 400/);
    });

    it('reports an unreachable API without a stack or the raw error', async () => {
      const api = client();
      await server.stop();

      const error = await failure(api.getScopes());

      expect(error).toBeInstanceOf(ToolError);
      expect(error.message).toContain(new URL(server.baseUrl).origin);
      // Restart so afterEach can stop it again.
      server = await FakeLoopbackServer.start();
    });

    it('reports a timeout', async () => {
      server.on(
        'GET',
        '/api/retrieve/scopes',
        () => new Promise(() => undefined),
      );

      await expect(client({}, 50).getScopes()).rejects.toThrow(
        'did not answer in time',
      );
    });

    it('reports a body that is not JSON', async () => {
      server.on('GET', '/api/retrieve/scopes', (_req, res) => {
        res.writeHead(200);
        res.end('not json');
      });

      await expect(client().getScopes()).rejects.toThrow('unexpected response');
    });

    it('does not follow a redirect, so the token cannot be sent elsewhere', async () => {
      const elsewhere = await FakeLoopbackServer.start();
      try {
        const file = join(directory, 'token');
        await writeFile(file, faker.string.alphanumeric(43));
        server.on('GET', '/api/retrieve/scopes', (_req, res) => {
          res.writeHead(302, { location: `${elsewhere.baseUrl}/steal` });
          res.end();
        });

        await expect(
          client({ CAA_API_TOKEN_FILE: file }).getScopes(),
        ).rejects.toThrow(ToolError);

        expect(elsewhere.requests).toHaveLength(0);
      } finally {
        await elsewhere.stop();
      }
    });
  });
});
