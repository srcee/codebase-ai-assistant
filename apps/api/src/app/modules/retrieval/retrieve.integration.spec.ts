import { Logger, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import type {
  PrivacyMode,
  RetrieveResponse,
  RetrieveScopesResponse,
} from '@codebase-ai/contracts';
import { type DatabaseHandle, schema } from '@codebase-ai/server-database';
import {
  axisVector,
  chunkFactory,
  DATABASE_SETUP_TIMEOUT_MS,
  describeWithDatabase,
  folderCollectionFactory,
  prepareDedicatedDatabase,
  projectFactory,
  sourceFactory,
  sourceFileFactory,
} from '@codebase-ai/server-database/testing';
import { testConfig } from '@codebase-ai/server-testing';
import {
  assertNotLeaked,
  CANARY_LOCAL_SOURCE,
  CANARY_SHAREABLE_SOURCE,
  faker,
} from '@codebase-ai/shared-testing';
import { authorizedAgent, bearer } from '../../../testing/authorized-agent';
import { createTestApp } from '../../../testing/create-test-app';
import { RetrievalTokenService } from '../auth/services/retrieval-token.service';
import { EmbeddingsService } from '../embeddings/services/embeddings.service';
import { EMBEDDING_PORT } from '../inference/types/embedding-port';
import { searchTermsFor } from '../ingestion/utils/identifier-terms';
import { NOT_SHAREABLE_MESSAGE } from './services/external-scope.service';

const { projects } = schema;

const QUERY_AXIS = 0;
const QUERY = 'computeInvoiceTotal';

describeWithDatabase('external retrieval routes', (baseUrl) => {
  let app: INestApplication;
  let handle: DatabaseHandle;
  let identity: string;

  const api = () => authorizedAgent(app);
  const create = () => ({ transient: { db: handle.db } });

  const newProject = (mode: PrivacyMode) =>
    projectFactory.create(
      {
        privacyMode: mode,
        // Distinctive, so a name that leaks cannot be mistaken for random text.
        name: `${mode}-project-${faker.string.alphanumeric(10)}`,
      },
      create(),
    );

  const seedSource = async (
    projectId: string,
    canary: string,
    factory: typeof sourceFactory = sourceFactory,
  ) => {
    const source = await factory.create(
      { projectId, name: `source-${faker.string.alphanumeric(10)}` },
      create(),
    );
    const file = await sourceFileFactory.create(
      { sourceId: source.id },
      create(),
    );
    const content = `export function ${QUERY}() { return '${canary}'; }`;
    await chunkFactory.create(
      {
        sourceId: source.id,
        fileId: file.id,
        title: null,
        content,
        searchTerms: searchTermsFor(content),
        embedding: axisVector(QUERY_AXIS),
        embeddingModel: identity,
        startLine: 1,
        endLine: 1,
        locator: { kind: 'lines', startLine: 1, endLine: 1 },
      },
      create(),
    );
    return source;
  };

  /** A project of the given mode holding one source. */
  const seed = async (
    mode: PrivacyMode,
    canary: string,
    factory: typeof sourceFactory = sourceFactory,
  ) => {
    const project = await newProject(mode);
    const source = await seedSource(project.id, canary, factory);
    return { project, source };
  };

  const retrieve = (body: object) => api().post('/retrieve').send(body);

  beforeAll(async () => {
    const prepared = await prepareDedicatedDatabase(baseUrl, 'retrieve');
    handle = prepared.handle;
    app = await createTestApp({
      config: testConfig({
        DATABASE_URL: prepared.url,
        EXTERNAL_DISCLOSURE_ENABLED: 'true',
      }),
      overrides: [
        {
          provide: EMBEDDING_PORT,
          useValue: {
            embedBatch: async (texts: readonly string[]) =>
              texts.map(() => axisVector(QUERY_AXIS)),
          },
        },
      ],
    });
    identity = app.get(EmbeddingsService, { strict: false }).identity;
  }, DATABASE_SETUP_TIMEOUT_MS);

  afterEach(async () => {
    jest.restoreAllMocks();
    await handle.db.delete(projects);
  });

  afterAll(async () => {
    await app?.close();
    await handle?.pool.end();
  });

  describe('POST /retrieve', () => {
    it('searches the sources of every public project when no scope is given', async () => {
      const { source: shareable } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );
      await seed('local', CANARY_LOCAL_SOURCE);
      await seed('local', CANARY_LOCAL_SOURCE);

      const response = await retrieve({ query: QUERY }).expect(200);
      const body = response.body as RetrieveResponse;

      expect(body.results.map((result) => result.sourceId)).toEqual([
        shareable.id,
      ]);
      expect(body.results[0].content).toContain(CANARY_SHAREABLE_SOURCE);
      assertNotLeaked(response.body, CANARY_LOCAL_SOURCE);
    });

    it('searches every source of a public project and names the project on each result', async () => {
      const { project, source } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );
      const docs = await seedSource(
        project.id,
        CANARY_SHAREABLE_SOURCE,
        folderCollectionFactory,
      );

      const response = await retrieve({
        query: QUERY,
        projectId: project.id,
      }).expect(200);
      const body = response.body as RetrieveResponse;

      expect(body.results.map((result) => result.sourceId).sort()).toEqual(
        [source.id, docs.id].sort(),
      );
      expect(
        body.results.every(
          (result) =>
            result.projectId === project.id &&
            result.projectName === project.name,
        ),
      ).toBe(true);
      expect(body.results.map((result) => result.sourceKind).sort()).toEqual([
        'code_repository',
        'document_collection',
      ]);
    });

    it('answers 403 with a fixed message for a private project and never names its sources', async () => {
      const { project, source } = await seed('local', CANARY_LOCAL_SOURCE);

      const response = await retrieve({
        query: QUERY,
        projectId: project.id,
      }).expect(403);

      expect(response.body.message).toBe(NOT_SHAREABLE_MESSAGE);
      assertNotLeaked(
        response.body,
        CANARY_LOCAL_SOURCE,
        source.name,
        project.name,
      );
    });

    it('answers 403 with a fixed message when a source of a private project is named', async () => {
      const { project: publicProject } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );
      const { project: privateProject, source: privateOne } = await seed(
        'local',
        CANARY_LOCAL_SOURCE,
      );

      const inPrivate = await retrieve({
        query: QUERY,
        projectId: privateProject.id,
        sourceIds: [privateOne.id],
      }).expect(403);
      const inPublic = await retrieve({
        query: QUERY,
        projectId: publicProject.id,
        sourceIds: [privateOne.id],
      }).expect(403);

      expect(inPrivate.body.message).toBe(NOT_SHAREABLE_MESSAGE);
      expect(inPublic.body).toEqual(inPrivate.body);
      assertNotLeaked(
        [inPrivate.body, inPublic.body],
        CANARY_LOCAL_SOURCE,
        CANARY_SHAREABLE_SOURCE,
        privateOne.name,
        privateOne.id,
        privateProject.name,
      );
    });

    it('answers an unknown project or source exactly like a private one', async () => {
      const { project: publicProject } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );
      const { project: privateProject } = await seed(
        'local',
        CANARY_LOCAL_SOURCE,
      );

      const bodies = [
        await retrieve({ query: QUERY, projectId: privateProject.id }),
        await retrieve({ query: QUERY, projectId: faker.string.uuid() }),
        await retrieve({
          query: QUERY,
          projectId: publicProject.id,
          sourceIds: [faker.string.uuid()],
        }),
      ].map((response) => {
        expect(response.status).toBe(403);
        return response.body;
      });

      expect(bodies[1]).toEqual(bodies[0]);
      expect(bodies[2]).toEqual(bodies[0]);
    });

    it('searches a named source of a public project', async () => {
      const { project, source: shareable } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );
      await seedSource(project.id, CANARY_SHAREABLE_SOURCE);

      const response = await retrieve({
        query: QUERY,
        projectId: project.id,
        sourceIds: [shareable.id],
      }).expect(200);

      expect(
        (response.body as RetrieveResponse).results.map((r) => r.sourceId),
      ).toEqual([shareable.id]);
    });

    it('answers 400 for source ids without a project', async () => {
      const { source } = await seed('shareable', CANARY_SHAREABLE_SOURCE);

      await retrieve({ query: QUERY, sourceIds: [source.id] }).expect(400);
    });

    it('excludes a project on the next request after it is made private again', async () => {
      const { project, source } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );
      const before = await retrieve({ query: QUERY }).expect(200);
      expect((before.body as RetrieveResponse).results).toHaveLength(1);

      await api()
        .put(`/projects/${project.id}/privacy-mode`)
        .send({ mode: 'local' })
        .expect(200);

      const after = await retrieve({ query: QUERY }).expect(200);
      expect(after.body).toEqual({
        results: [],
        candidateCount: 0,
        truncated: false,
      });
      assertNotLeaked(after.body, CANARY_SHAREABLE_SOURCE);
      await retrieve({ query: QUERY, projectId: project.id }).expect(403);
      await retrieve({
        query: QUERY,
        projectId: project.id,
        sourceIds: [source.id],
      }).expect(403);
    });

    it('returns evidence without scores, ranks, chunk ids, or disk paths', async () => {
      const { source } = await seed('shareable', CANARY_SHAREABLE_SOURCE);

      const response = await retrieve({ query: QUERY }).expect(200);
      const [result] = (response.body as RetrieveResponse).results;

      expect(Object.keys(result).sort()).toEqual([
        'content',
        'contentKind',
        'location',
        'locator',
        'projectId',
        'projectName',
        'relativePath',
        'sourceId',
        'sourceKind',
        'sourceName',
        'title',
      ]);
      expect(result.location).toBe('L1');
      assertNotLeaked(response.body, source.canonicalPath ?? '');
    });

    it('says when candidates were left out and lets a limit show them', async () => {
      const { source } = await seed('shareable', CANARY_SHAREABLE_SOURCE);
      for (const suffix of ['A', 'B']) {
        const file = await sourceFileFactory.create(
          { sourceId: source.id },
          create(),
        );
        await chunkFactory.create(
          {
            sourceId: source.id,
            fileId: file.id,
            title: null,
            content: `export function ${QUERY}${suffix}() {}`,
            searchTerms: `${QUERY}${suffix}`.toLowerCase(),
            embedding: axisVector(QUERY_AXIS),
            embeddingModel: identity,
            startLine: 1,
            endLine: 1,
            locator: { kind: 'lines', startLine: 1, endLine: 1 },
          },
          create(),
        );
      }

      const cut = (await retrieve({ query: QUERY, limit: 1 }).expect(200))
        .body as RetrieveResponse;
      const all = (await retrieve({ query: QUERY }).expect(200))
        .body as RetrieveResponse;

      expect(cut.results).toHaveLength(1);
      expect(cut).toMatchObject({ candidateCount: 3, truncated: true });
      expect(all.results).toHaveLength(3);
      expect(all).toMatchObject({ candidateCount: 3, truncated: false });
    });

    it('logs counts only', async () => {
      await seed('shareable', CANARY_SHAREABLE_SOURCE);
      const { project: privateProject, source: privateOne } = await seed(
        'local',
        CANARY_LOCAL_SOURCE,
      );
      const messages: unknown[] = [];
      for (const method of ['log', 'warn', 'error', 'debug'] as const) {
        jest
          .spyOn(Logger.prototype, method)
          .mockImplementation((...args: unknown[]) => void messages.push(args));
      }

      await retrieve({ query: QUERY }).expect(200);
      await retrieve({
        query: QUERY,
        projectId: privateProject.id,
      }).expect(403);
      await api().get('/retrieve/scopes').expect(200);

      expect(JSON.stringify(messages)).toContain('retrieve results=1');
      assertNotLeaked(
        messages,
        CANARY_LOCAL_SOURCE,
        CANARY_SHAREABLE_SOURCE,
        QUERY,
        privateOne.name,
        privateProject.name,
      );
    });
  });

  describe('GET /retrieve/scopes', () => {
    it('lists public projects and their sources, without private names or paths', async () => {
      const { project: publicProject, source: shareableRepo } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );
      const shareableDocs = await seedSource(
        publicProject.id,
        CANARY_SHAREABLE_SOURCE,
        folderCollectionFactory,
      );
      const { project: privateProject, source: privateOne } = await seed(
        'local',
        CANARY_LOCAL_SOURCE,
      );

      const response = await api().get('/retrieve/scopes').expect(200);
      const body = response.body as RetrieveScopesResponse;

      expect(body.projects).toHaveLength(1);
      const [listed] = body.projects;
      expect(listed.id).toBe(publicProject.id);
      expect(listed.name).toBe(publicProject.name);
      expect(listed.sources.map((source) => source.id).sort()).toEqual(
        [shareableRepo.id, shareableDocs.id].sort(),
      );
      expect(listed.sources.find((s) => s.id === shareableDocs.id)?.kind).toBe(
        'document_collection',
      );
      assertNotLeaked(
        body,
        privateOne.name,
        privateOne.id,
        privateProject.name,
        privateProject.id,
        '/synthetic/',
        'relativePath',
        'canonicalPath',
      );
    });

    it('is empty when every project is private', async () => {
      await seed('local', CANARY_LOCAL_SOURCE);

      const response = await api().get('/retrieve/scopes').expect(200);

      expect(response.body).toEqual({ projects: [] });
    });

    it('drops a project from the list once it is private again', async () => {
      const { project } = await seed('shareable', CANARY_SHAREABLE_SOURCE);
      await api()
        .put(`/projects/${project.id}/privacy-mode`)
        .send({ mode: 'local' })
        .expect(200);

      const response = await api().get('/retrieve/scopes').expect(200);

      expect(response.body).toEqual({ projects: [] });
    });
  });

  describe('with a retrieval token', () => {
    const tokenAgent = (token: string) => ({
      get: (path: string) =>
        request(app.getHttpServer())
          .get(path)
          .set('Authorization', bearer(token)),
      post: (path: string) =>
        request(app.getHttpServer())
          .post(path)
          .set('Authorization', bearer(token)),
    });
    const tokenFor = (projectId: string) =>
      app.get(RetrievalTokenService, { strict: false }).issue(projectId, 600)
        .token;

    it('lists and searches only its own project', async () => {
      const { project: own, source: ownSource } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );
      const { project: other } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );
      const agent = tokenAgent(tokenFor(own.id));

      const scopes = await agent.get('/retrieve/scopes').expect(200);
      const found = await agent
        .post('/retrieve')
        .send({ query: QUERY })
        .expect(200);

      expect((scopes.body as RetrieveScopesResponse).projects).toEqual([
        {
          id: own.id,
          name: own.name,
          sources: [
            { id: ownSource.id, name: ownSource.name, kind: 'code_repository' },
          ],
        },
      ]);
      expect(
        (found.body as RetrieveResponse).results.map((r) => r.projectId),
      ).toEqual([own.id]);
      assertNotLeaked(found.body, other.name, other.id);
    });

    it('is refused another project, whether public or private, with the sharing message', async () => {
      const { project: own } = await seed('shareable', CANARY_SHAREABLE_SOURCE);
      const { project: other, source: otherSource } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );
      const { project: hidden } = await seed('local', CANARY_LOCAL_SOURCE);
      const agent = tokenAgent(tokenFor(own.id));

      for (const projectId of [other.id, hidden.id]) {
        const response = await agent
          .post('/retrieve')
          .send({ query: QUERY, projectId })
          .expect(403);
        expect(response.body).toMatchObject({ message: NOT_SHAREABLE_MESSAGE });
      }
      await agent
        .post('/retrieve/grep')
        .send({ pattern: QUERY, projectId: other.id })
        .expect(403);
      await agent
        .post('/retrieve')
        .send({ query: QUERY, projectId: own.id, sourceIds: [otherSource.id] })
        .expect(403);
    });

    it('stops working once its project turns private', async () => {
      const { project } = await seed('shareable', CANARY_SHAREABLE_SOURCE);
      const agent = tokenAgent(tokenFor(project.id));
      await api()
        .put(`/projects/${project.id}/privacy-mode`)
        .send({ mode: 'local' })
        .expect(200);

      await agent.post('/retrieve').send({ query: QUERY }).expect(403);
      const scopes = await agent.get('/retrieve/scopes').expect(200);

      expect(scopes.body).toEqual({ projects: [] });
    });
  });
});
