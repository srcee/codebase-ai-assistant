import { Logger, type INestApplication } from '@nestjs/common';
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
import { authorizedAgent } from '../../../testing/authorized-agent';
import { createTestApp } from '../../../testing/create-test-app';
import { EmbeddingsService } from '../embeddings/services/embeddings.service';
import { EMBEDDING_PORT } from '../inference/types/embedding-port';
import { searchTermsFor } from '../ingestion/utils/identifier-terms';
import { SOURCE_NOT_SHAREABLE_MESSAGE } from './services/external-scope.service';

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

    it('searches every source of a public project', async () => {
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
      expect(body.excludedSourceCount).toBe(0);
    });

    it('returns nothing for a private project and never names its sources', async () => {
      const { project, source } = await seed('local', CANARY_LOCAL_SOURCE);

      const response = await retrieve({
        query: QUERY,
        projectId: project.id,
      }).expect(200);

      expect(response.body).toEqual({ results: [], excludedSourceCount: 1 });
      assertNotLeaked(response.body, CANARY_LOCAL_SOURCE, source.name);
    });

    it('answers 403 with a fixed message when a source of a private project is named', async () => {
      const { source: shareable } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );
      const { source: privateOne } = await seed('local', CANARY_LOCAL_SOURCE);

      const response = await retrieve({
        query: QUERY,
        sourceIds: [shareable.id, privateOne.id],
      }).expect(403);

      expect(response.body.message).toBe(SOURCE_NOT_SHAREABLE_MESSAGE);
      assertNotLeaked(
        response.body,
        CANARY_LOCAL_SOURCE,
        CANARY_SHAREABLE_SOURCE,
        privateOne.name,
        privateOne.id,
      );
    });

    it('answers an unknown source exactly like a private one', async () => {
      const { source: privateOne } = await seed('local', CANARY_LOCAL_SOURCE);

      const unknown = await retrieve({
        query: QUERY,
        sourceIds: [faker.string.uuid()],
      }).expect(403);
      const local = await retrieve({
        query: QUERY,
        sourceIds: [privateOne.id],
      }).expect(403);

      expect(unknown.body).toEqual(local.body);
    });

    it('searches a named source of a public project', async () => {
      const { source: shareable } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );
      await seed('shareable', CANARY_SHAREABLE_SOURCE);

      const response = await retrieve({
        query: QUERY,
        sourceIds: [shareable.id],
      }).expect(200);

      expect(
        (response.body as RetrieveResponse).results.map((r) => r.sourceId),
      ).toEqual([shareable.id]);
    });

    it('answers 404 for an unknown project and 400 for two scopes', async () => {
      const { source: shareable } = await seed(
        'shareable',
        CANARY_SHAREABLE_SOURCE,
      );

      await retrieve({ query: QUERY, projectId: faker.string.uuid() }).expect(
        404,
      );
      await retrieve({
        query: QUERY,
        projectId: faker.string.uuid(),
        sourceIds: [shareable.id],
      }).expect(400);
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
      expect(after.body).toEqual({ results: [], excludedSourceCount: 0 });
      assertNotLeaked(after.body, CANARY_SHAREABLE_SOURCE);
      await retrieve({ query: QUERY, sourceIds: [source.id] }).expect(403);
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
        'relativePath',
        'sourceId',
        'sourceKind',
        'sourceName',
        'title',
      ]);
      expect(result.location).toBe('L1');
      assertNotLeaked(response.body, source.canonicalPath ?? '');
    });

    it('logs counts only', async () => {
      await seed('shareable', CANARY_SHAREABLE_SOURCE);
      const { source: privateOne } = await seed('local', CANARY_LOCAL_SOURCE);
      const messages: unknown[] = [];
      for (const method of ['log', 'warn', 'error', 'debug'] as const) {
        jest
          .spyOn(Logger.prototype, method)
          .mockImplementation((...args: unknown[]) => void messages.push(args));
      }

      await retrieve({ query: QUERY }).expect(200);
      await retrieve({
        query: QUERY,
        sourceIds: [privateOne.id],
      }).expect(403);
      await api().get('/retrieve/scopes').expect(200);

      expect(JSON.stringify(messages)).toContain(
        'retrieve results=1 excluded=0',
      );
      assertNotLeaked(
        messages,
        CANARY_LOCAL_SOURCE,
        CANARY_SHAREABLE_SOURCE,
        QUERY,
        privateOne.name,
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

      expect(body.sources.map((source) => source.id).sort()).toEqual(
        [shareableRepo.id, shareableDocs.id].sort(),
      );
      expect(body.sources.find((s) => s.id === shareableDocs.id)?.kind).toBe(
        'document_collection',
      );
      expect(body.projects).toEqual([
        {
          id: publicProject.id,
          name: publicProject.name,
          shareableSourceCount: 2,
          excludedSourceCount: 0,
        },
      ]);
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

      expect(response.body).toEqual({ sources: [], projects: [] });
    });

    it('drops a project from the list once it is private again', async () => {
      const { project } = await seed('shareable', CANARY_SHAREABLE_SOURCE);
      await api()
        .put(`/projects/${project.id}/privacy-mode`)
        .send({ mode: 'local' })
        .expect(200);

      const response = await api().get('/retrieve/scopes').expect(200);

      expect(response.body).toEqual({ sources: [], projects: [] });
    });
  });
});
