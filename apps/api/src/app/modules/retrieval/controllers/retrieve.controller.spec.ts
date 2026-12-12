import { type INestApplication, Logger } from '@nestjs/common';
import request from 'supertest';
import type {
  RetrieveResponse,
  RetrieveScopesResponse,
} from '@codebase-ai/contracts';
import { testConfig } from '@codebase-ai/server-testing';
import {
  assertNotLeaked,
  CANARY_SHAREABLE_SOURCE,
  faker,
} from '@codebase-ai/shared-testing';
import { authorizedAgent } from '../../../../testing/authorized-agent';
import { createTestApp } from '../../../../testing/create-test-app';
import { retrievedChunkFactory } from '../../../../testing/factories/search-candidate.factory';
import { RetrievalService } from '../services/retrieval.service';
import { ExternalScopeService } from '../services/external-scope.service';

describe('RetrieveController', () => {
  // Every test boots the whole app, which can take over 5s during a parallel coverage run.
  jest.setTimeout(30_000);

  const search = jest.fn();
  const resolve = jest.fn();
  const listScopes = jest.fn();
  let app: INestApplication | undefined;

  const start = async (env: Record<string, string>) => {
    app = await createTestApp({
      config: testConfig(env),
      overrides: [
        { provide: RetrievalService, useValue: { search } },
        { provide: ExternalScopeService, useValue: { resolve, listScopes } },
      ],
    });
    return app;
  };

  const validBody = () => ({
    query: faker.lorem.sentence(),
    projectId: faker.string.uuid(),
    sourceIds: [faker.string.uuid()],
  });

  beforeEach(() => {
    search.mockReset().mockResolvedValue([]);
    resolve
      .mockReset()
      .mockResolvedValue({ sourceIds: [], projectOfSource: new Map() });
    listScopes.mockReset().mockResolvedValue({ projects: [] });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await app?.close();
    app = undefined;
  });

  describe('when external disclosure is off', () => {
    it.each([
      ['GET', '/retrieve/scopes'],
      ['POST', '/retrieve'],
    ])('answers 404 to an authorized %s %s', async (method, path) => {
      const agent = authorizedAgent(await start({}));
      await (
        method === 'GET' ? agent.get(path) : agent.post(path).send(validBody())
      ).expect(404);
      expect(resolve).not.toHaveBeenCalled();
      expect(listScopes).not.toHaveBeenCalled();
      expect(search).not.toHaveBeenCalled();
    });

    it.each([
      ['GET', '/retrieve/scopes'],
      ['POST', '/retrieve'],
    ])('answers 401 before 404 to an anonymous %s %s', async (method, path) => {
      const server = (await start({})).getHttpServer();
      const call =
        method === 'GET'
          ? request(server).get(path)
          : request(server).post(path).send(validBody());
      await call.expect(401);
    });
  });

  describe('when external disclosure is on', () => {
    const enabled = { EXTERNAL_DISCLOSURE_ENABLED: 'true' };

    it('requires the token', async () => {
      const server = (await start(enabled)).getHttpServer();
      await request(server).get('/retrieve/scopes').expect(401);
      await request(server).post('/retrieve').send(validBody()).expect(401);
      expect(search).not.toHaveBeenCalled();
    });

    it('lists the scopes the service reports', async () => {
      const scopes: RetrieveScopesResponse = {
        projects: [
          {
            id: faker.string.uuid(),
            name: faker.word.noun(),
            sources: [
              {
                id: faker.string.uuid(),
                name: faker.word.noun(),
                kind: 'code_repository',
              },
            ],
          },
        ],
      };
      listScopes.mockResolvedValue(scopes);

      const response = await authorizedAgent(await start(enabled))
        .get('/retrieve/scopes')
        .expect(200);

      expect(response.body).toEqual(scopes);
    });

    it('searches the sources the scope service allows and maps the evidence', async () => {
      const sourceIds = [faker.string.uuid()];
      const chunk = retrievedChunkFactory.build({
        content: CANARY_SHAREABLE_SOURCE,
        locator: { kind: 'lines', startLine: 10, endLine: 24 },
        sources: ['vector', 'lexical'],
        vectorRank: 2,
        lexicalRank: 1,
      });
      const project = { id: faker.string.uuid(), name: faker.word.noun() };
      resolve.mockResolvedValue({
        sourceIds,
        projectOfSource: new Map([[chunk.sourceId, project]]),
      });
      search.mockResolvedValue([chunk]);
      const body = validBody();

      const response = await authorizedAgent(await start(enabled))
        .post('/retrieve')
        .send({ ...body, query: `  ${body.query}  ` })
        .expect(200);

      expect(resolve).toHaveBeenCalledWith(body);
      expect(search).toHaveBeenCalledWith({ query: body.query, sourceIds });
      expect(response.body as RetrieveResponse).toEqual({
        results: [
          {
            projectId: project.id,
            projectName: project.name,
            sourceId: chunk.sourceId,
            sourceName: chunk.sourceName,
            sourceKind: chunk.sourceKind,
            relativePath: chunk.relativePath,
            title: chunk.title,
            contentKind: chunk.contentKind,
            locator: chunk.locator,
            location: 'L10-L24',
            content: CANARY_SHAREABLE_SOURCE,
          },
        ],
      });
    });

    it('skips the search when nothing may be disclosed', async () => {
      const response = await authorizedAgent(await start(enabled))
        .post('/retrieve')
        .send({ query: faker.lorem.sentence() })
        .expect(200);

      expect(search).not.toHaveBeenCalled();
      expect(response.body).toEqual({ results: [] });
    });

    it('accepts a request with no scope', async () => {
      await authorizedAgent(await start(enabled))
        .post('/retrieve')
        .send({ query: faker.lorem.sentence() })
        .expect(200);
      expect(resolve).toHaveBeenCalled();
    });

    it('logs counts only', async () => {
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      const query = faker.lorem.sentence();
      const chunk = retrievedChunkFactory.build({
        content: CANARY_SHAREABLE_SOURCE,
      });
      resolve.mockResolvedValue({
        sourceIds: [chunk.sourceId],
        projectOfSource: new Map([
          [
            chunk.sourceId,
            { id: faker.string.uuid(), name: faker.word.noun() },
          ],
        ]),
      });
      search.mockResolvedValue([chunk]);

      await authorizedAgent(await start(enabled))
        .post('/retrieve')
        .send({ query, projectId: faker.string.uuid() })
        .expect(200);
      await authorizedAgent(app as INestApplication)
        .get('/retrieve/scopes')
        .expect(200);

      const lines = log.mock.calls.map(([message]) => String(message));
      expect(lines).toContain('retrieve results=1');
      expect(lines).toContain('retrieve scopes projects=0 sources=0');
      assertNotLeaked(lines, query, CANARY_SHAREABLE_SOURCE);
    });

    it.each([
      ['no query', { sourceIds: [faker.string.uuid()] }],
      ['a blank query', { query: '   ', sourceIds: [faker.string.uuid()] }],
      [
        'a query over 2000 characters',
        { query: 'a'.repeat(2001), sourceIds: [faker.string.uuid()] },
      ],
      ['an invalid project id', { query: 'x', projectId: 'nope' }],
      ['an empty source list', { query: 'x', sourceIds: [] }],
      ['an invalid source id', { query: 'x', sourceIds: ['nope'] }],
      [
        'more than 20 sources',
        {
          query: 'x',
          sourceIds: Array.from({ length: 21 }, () => faker.string.uuid()),
        },
      ],
      ['an extra property', { ...validBody(), provider: 'remote' }],
    ])('rejects %s with 400', async (_label, body) => {
      await authorizedAgent(await start(enabled))
        .post('/retrieve')
        .send(body)
        .expect(400);
      expect(search).not.toHaveBeenCalled();
      expect(resolve).not.toHaveBeenCalled();
    });
  });
});
