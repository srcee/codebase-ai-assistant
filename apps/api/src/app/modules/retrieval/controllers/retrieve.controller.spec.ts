import { type INestApplication, Logger } from '@nestjs/common';
import request from 'supertest';
import type {
  GrepResponse,
  RetrieveResponse,
  RetrieveScopesResponse,
} from '@codebase-ai/contracts';
import { testConfig } from '@codebase-ai/server-testing';
import {
  assertNotLeaked,
  CANARY_SHAREABLE_SOURCE,
  faker,
  grepMatchFactory,
} from '@codebase-ai/shared-testing';
import { authorizedAgent } from '../../../../testing/authorized-agent';
import { createTestApp } from '../../../../testing/create-test-app';
import { retrievedChunkFactory } from '../../../../testing/factories/search-candidate.factory';
import { RetrievalService } from '../services/retrieval.service';
import { ExternalScopeService } from '../services/external-scope.service';
import { GrepService } from '../services/grep.service';
import { EMPTY_GREP_OUTCOME } from '../types/grep-outcome';

describe('RetrieveController', () => {
  // Every test boots the whole app, which can take over 5s during a parallel coverage run.
  jest.setTimeout(30_000);

  const searchWithStats = jest.fn();
  const grep = jest.fn();
  const resolve = jest.fn();
  const listScopes = jest.fn();
  let app: INestApplication | undefined;

  const start = async (env: Record<string, string>) => {
    app = await createTestApp({
      config: testConfig(env),
      overrides: [
        { provide: RetrievalService, useValue: { searchWithStats } },
        { provide: GrepService, useValue: { search: grep } },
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
    searchWithStats
      .mockReset()
      .mockResolvedValue({ chunks: [], candidateCount: 0 });
    grep.mockReset().mockResolvedValue(EMPTY_GREP_OUTCOME);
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
      ['POST', '/retrieve/grep'],
    ])('answers 404 to an authorized %s %s', async (method, path) => {
      const agent = authorizedAgent(await start({}));
      await (
        method === 'GET' ? agent.get(path) : agent.post(path).send(validBody())
      ).expect(404);
      expect(resolve).not.toHaveBeenCalled();
      expect(listScopes).not.toHaveBeenCalled();
      expect(searchWithStats).not.toHaveBeenCalled();
      expect(grep).not.toHaveBeenCalled();
    });

    it.each([
      ['GET', '/retrieve/scopes'],
      ['POST', '/retrieve'],
      ['POST', '/retrieve/grep'],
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
      await request(server)
        .post('/retrieve/grep')
        .send({ pattern: 'x' })
        .expect(401);
      expect(searchWithStats).not.toHaveBeenCalled();
      expect(grep).not.toHaveBeenCalled();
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
      searchWithStats.mockResolvedValue({ chunks: [chunk], candidateCount: 3 });
      const body = validBody();

      const response = await authorizedAgent(await start(enabled))
        .post('/retrieve')
        .send({ ...body, query: `  ${body.query}  ` })
        .expect(200);

      expect(resolve).toHaveBeenCalledWith(body, undefined);
      expect(searchWithStats).toHaveBeenCalledWith({
        query: body.query,
        sourceIds,
      });
      expect(response.body as RetrieveResponse).toEqual({
        candidateCount: 3,
        truncated: true,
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

      expect(searchWithStats).not.toHaveBeenCalled();
      expect(response.body).toEqual({
        results: [],
        candidateCount: 0,
        truncated: false,
      });
    });

    it('passes the limit on and reports nothing cut when all candidates fit', async () => {
      const chunk = retrievedChunkFactory.build();
      resolve.mockResolvedValue({
        sourceIds: [chunk.sourceId],
        projectOfSource: new Map([
          [
            chunk.sourceId,
            { id: faker.string.uuid(), name: faker.word.noun() },
          ],
        ]),
      });
      searchWithStats.mockResolvedValue({ chunks: [chunk], candidateCount: 1 });

      const response = await authorizedAgent(await start(enabled))
        .post('/retrieve')
        .send({ query: 'x', limit: 12 })
        .expect(200);

      expect(searchWithStats).toHaveBeenCalledWith(
        expect.objectContaining({ limit: 12 }),
      );
      expect(response.body).toMatchObject({
        candidateCount: 1,
        truncated: false,
      });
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
      searchWithStats.mockResolvedValue({ chunks: [chunk], candidateCount: 1 });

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
      ['a limit of 0', { query: 'x', limit: 0 }],
      ['a limit over 30', { query: 'x', limit: 31 }],
      ['a fractional limit', { query: 'x', limit: 2.5 }],
    ])('rejects %s with 400', async (_label, body) => {
      await authorizedAgent(await start(enabled))
        .post('/retrieve')
        .send(body)
        .expect(400);
      expect(searchWithStats).not.toHaveBeenCalled();
      expect(resolve).not.toHaveBeenCalled();
    });
  });

  describe('POST /retrieve/grep when external disclosure is on', () => {
    const enabled = { EXTERNAL_DISCLOSURE_ENABLED: 'true' };
    const post = async (body: object) =>
      authorizedAgent(await start(enabled))
        .post('/retrieve/grep')
        .send(body);

    it('searches the allowed sources with the defaults and maps the project', async () => {
      const sourceIds = [faker.string.uuid()];
      const hit = {
        sourceId: sourceIds[0],
        sourceName: faker.word.noun(),
        relativePath: 'src/a.ts',
        line: 7,
        text: CANARY_SHAREABLE_SOURCE,
      };
      const project = { id: faker.string.uuid(), name: faker.word.noun() };
      resolve.mockResolvedValue({
        sourceIds,
        projectOfSource: new Map([[hit.sourceId, project]]),
      });
      grep.mockResolvedValue({
        ...EMPTY_GREP_OUTCOME,
        matches: [hit],
        totalHits: 3,
        fileCount: 1,
        files: [{ ...hit, hits: 3 }],
        searchedFiles: 9,
        skippedPaths: 2,
      });

      const response = await post({ pattern: 'needle' });

      expect(response.status).toBe(200);
      expect(grep).toHaveBeenCalledWith({
        pattern: 'needle',
        mode: 'exact',
        caseSensitive: false,
        pathGlob: undefined,
        sourceIds,
      });
      const body = response.body as GrepResponse;
      expect(body).toMatchObject({
        totalHits: 3,
        fileCount: 1,
        truncated: true,
        searchedFiles: 9,
        skippedPaths: 2,
        failedFiles: 0,
      });
      expect(body.matches).toEqual([
        grepMatchFactory.build({
          ...hit,
          projectId: project.id,
          projectName: project.name,
        }),
      ]);
      expect(body.files).toEqual([
        expect.objectContaining({ projectId: project.id, hits: 3 }),
      ]);
    });

    it('passes mode, case, and glob on', async () => {
      await post({
        pattern: 'a.b',
        mode: 'regex',
        caseSensitive: true,
        pathGlob: '**/*.json',
      }).then((response) => expect(response.status).toBe(200));

      expect(grep).toHaveBeenCalledWith(
        expect.objectContaining({
          mode: 'regex',
          caseSensitive: true,
          pathGlob: '**/*.json',
        }),
      );
    });

    it('is not truncated when every hit is listed', async () => {
      const response = await post({ pattern: 'x' });
      expect((response.body as GrepResponse).truncated).toBe(false);
    });

    it('logs counts only', async () => {
      const log = jest.spyOn(Logger.prototype, 'log').mockImplementation();
      const pattern = `${CANARY_SHAREABLE_SOURCE}-pattern`;
      grep.mockResolvedValue({
        ...EMPTY_GREP_OUTCOME,
        totalHits: 4,
        fileCount: 2,
      });

      await post({ pattern });

      const lines = log.mock.calls.map(([message]) => String(message));
      expect(lines).toContain('retrieve grep hits=4 files=2');
      assertNotLeaked(lines, pattern, CANARY_SHAREABLE_SOURCE);
    });

    it.each([
      ['no pattern', {}],
      ['an empty pattern', { pattern: '' }],
      ['a pattern over 200 characters', { pattern: 'a'.repeat(201) }],
      ['a pattern with a line break', { pattern: 'a\nb' }],
      ['an unknown mode', { pattern: 'x', mode: 'fuzzy' }],
      ['a text case flag', { pattern: 'x', caseSensitive: 'yes' }],
      ['an empty glob', { pattern: 'x', pathGlob: '' }],
      [
        'a glob over 200 characters',
        { pattern: 'x', pathGlob: 'a'.repeat(201) },
      ],
      ['an invalid project id', { pattern: 'x', projectId: 'nope' }],
      ['an empty source list', { pattern: 'x', sourceIds: [] }],
      ['an extra property', { pattern: 'x', query: 'y' }],
    ])('rejects %s with 400', async (_label, body) => {
      const response = await post(body);
      expect(response.status).toBe(400);
      expect(grep).not.toHaveBeenCalled();
      expect(resolve).not.toHaveBeenCalled();
    });
  });
});
