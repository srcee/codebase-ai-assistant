import { mkdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Logger, type INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type {
  CodebaseResponse,
  DocumentCollectionResponse,
  FolderRootsResponse,
  IndexJobResponse,
  LatestIndexJobResponse,
  ProjectResponse,
  ProjectSyncResponse,
} from '@codebase-ai/contracts';
import { type DatabaseHandle, schema } from '@codebase-ai/server-database';
import {
  DATABASE_SETUP_TIMEOUT_MS,
  describeWithDatabase,
  prepareDedicatedDatabase,
  sourceFactory,
} from '@codebase-ai/server-database/testing';
import {
  buildEmbeddingVectors,
  createSandbox,
  makeGitRepository,
  type Sandbox,
  testConfig,
  writeFiles,
} from '@codebase-ai/server-testing';
import { assertNotLeaked, faker } from '@codebase-ai/shared-testing';
import { authorizedAgent } from '../../../testing/authorized-agent';
import { createTestApp } from '../../../testing/create-test-app';
import { IndexJobRunnerService } from '../indexing/services/index-job-runner.service';
import { EMBEDDING_PORT } from '../inference/types/embedding-port';

const { chunks, projects, sourceFiles } = schema;

const REFUSAL = 'Folder is not available.';

const FILES = {
  'src/a.ts': 'export function alpha(): number {\n  return 1;\n}\n',
  'src/b.ts': 'export function beta(): number {\n  return 2;\n}\n',
};

// Parse workers load TypeScript through ts-node in specs, which takes a moment per worker.
jest.setTimeout(60_000);

describeWithDatabase('linked sources API', (baseUrl) => {
  let app: INestApplication;
  let handle: DatabaseHandle;
  let box: Sandbox;
  let rootId: string;
  let projectId: string;
  let dimensions: number;
  const embedBatch = jest.fn<Promise<number[][]>, [readonly string[]]>();

  const api = () => authorizedAgent(app);
  const runner = () => app.get(IndexJobRunnerService, { strict: false });
  const unique = (prefix: string) =>
    `${prefix}-${faker.string.alphanumeric(8).toLowerCase()}`;
  const embeddedCount = () =>
    embedBatch.mock.calls.reduce((sum, [texts]) => sum + texts.length, 0);

  /** The next embedding call waits until the returned function is called, even if that happens first. */
  const blockEmbeddings = (): (() => void) => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    embedBatch.mockImplementationOnce(async (texts) => {
      await gate;
      return buildEmbeddingVectors(texts.length, dimensions);
    });
    return release;
  };

  const createProject = async (): Promise<string> =>
    (
      (
        await api()
          .post('/projects')
          .send({ name: unique('project') })
          .expect(201)
      ).body as ProjectResponse
    ).id;

  const link = (body: object, inProject = projectId) =>
    api().post(`/projects/${inProject}/sources`).send(body);

  const repository = (name: string) => {
    const path = makeGitRepository(box.root, name);
    writeFiles(path, FILES);
    return path;
  };

  const linkRepository = async (name: string): Promise<CodebaseResponse> =>
    (
      await link({ kind: 'code_repository', root: rootId, path: name }).expect(
        201,
      )
    ).body as CodebaseResponse;

  const reindex = async (
    id: string,
    kind: 'codebases' | 'document-collections' = 'codebases',
  ): Promise<LatestIndexJobResponse> => {
    await api().post(`/sources/${id}/index`).expect(202);
    await runner().whenIdle();
    return (await api().get(`/${kind}/${id}/index-jobs/latest`).expect(200))
      .body as LatestIndexJobResponse;
  };

  const filesOf = (id: string) =>
    handle.db.select().from(sourceFiles).where(eq(sourceFiles.sourceId, id));
  const chunksOf = (id: string) =>
    handle.db.select().from(chunks).where(eq(chunks.sourceId, id));

  beforeAll(async () => {
    box = createSandbox('caa-sources-');
    mkdirSync(box.root, { recursive: true });
    const prepared = await prepareDedicatedDatabase(baseUrl, 'sources');
    handle = prepared.handle;
    const config = testConfig({
      DATABASE_URL: prepared.url,
      ALLOWED_REPO_ROOTS: box.root,
      ALLOWED_DOCUMENT_ROOTS: box.root,
      INFERENCE_MAX_RETRIES: '0',
      INDEXING_EMBED_CONCURRENCY: '1',
    });
    dimensions = config.inference.embeddingDimensions;
    app = await createTestApp({
      config,
      overrides: [{ provide: EMBEDDING_PORT, useValue: { embedBatch } }],
    });
    rootId = (
      (await api().get('/folders/roots').expect(200))
        .body as FolderRootsResponse
    ).roots[0].id;
  }, DATABASE_SETUP_TIMEOUT_MS);

  beforeEach(async () => {
    embedBatch.mockReset();
    embedBatch.mockImplementation(async (texts) =>
      buildEmbeddingVectors(texts.length, dimensions),
    );
    projectId = await createProject();
  });

  afterEach(async () => {
    await runner().whenIdle();
    await handle.db.delete(projects);
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app?.close();
    await handle?.pool.end();
    box?.dispose();
  });

  describe('POST /projects/:id/sources', () => {
    it('links a repository and returns the path relative to its root', async () => {
      const name = unique('alpha');
      repository(name);

      const response = await link({
        kind: 'code_repository',
        root: rootId,
        path: name,
      }).expect(201);

      expect(response.body).toEqual({
        id: expect.any(String),
        projectId,
        name,
        origin: 'folder',
        relativePath: name,
        status: 'registered',
        lastIndexedCommit: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
      assertNotLeaked(response.body, box.path, box.root);
    });

    it('links documentation under the folder name, or the given name', async () => {
      writeFiles(join(box.root, 'group', 'guides'), { 'a.md': '# A\n' });
      writeFiles(join(box.root, 'group', 'notes'), { 'a.md': '# A\n' });

      const named = await link({
        kind: 'document_collection',
        root: rootId,
        path: 'group/guides',
      }).expect(201);
      const custom = await link({
        kind: 'document_collection',
        root: rootId,
        path: 'group/notes',
        name: '  Team notes  ',
      }).expect(201);

      expect(named.body).toMatchObject({
        name: 'guides',
        origin: 'folder',
        relativePath: 'group/guides',
        projectId,
      });
      expect(custom.body.name).toBe('Team notes');
    });

    it('applies REPO_REQUIRE_GIT_DIR to code only', async () => {
      const name = unique('plain');
      writeFiles(join(box.root, name), { 'a.md': '# A\n' });

      await link({ kind: 'code_repository', root: rootId, path: name }).expect(
        400,
      );
      await link({
        kind: 'document_collection',
        root: rootId,
        path: name,
      }).expect(201);
    });

    it('answers 404 for an unknown project and 409 for a folder linked twice', async () => {
      const name = unique('alpha');
      repository(name);
      const body = { kind: 'code_repository', root: rootId, path: name };

      await link(body, faker.string.uuid()).expect(404);
      await link(body).expect(201);
      await link(body).expect(409);
      await link(body, await createProject()).expect(409);
    });

    it.each([
      ['an unknown root', () => ({ root: 'nope', path: 'x' })],
      ['a traversal path', () => ({ path: '../outside' })],
      ['a missing folder', () => ({ path: 'does-not-exist' })],
    ])('refuses %s with the fixed folder message', async (_label, body) => {
      const response = await link({
        kind: 'document_collection',
        root: rootId,
        ...body(),
      }).expect(400);
      expect(response.body.message).toBe(REFUSAL);
      assertNotLeaked(response.body, box.path);
    });

    it.each([
      ['no kind', { root: 'x', path: 'x' }],
      ['an unknown kind', { kind: 'wiki', root: 'x', path: 'x' }],
      ['no root', { kind: 'code_repository', path: 'x' }],
      [
        'a typed absolute location field',
        { kind: 'code_repository', root: 'x', path: 'x', canonicalPath: '/x' },
      ],
      [
        'a privacy mode',
        {
          kind: 'code_repository',
          root: 'x',
          path: 'x',
          privacyMode: 'shareable',
        },
      ],
      [
        'an overlong name',
        {
          kind: 'code_repository',
          root: 'x',
          path: 'x',
          name: 'n'.repeat(101),
        },
      ],
    ])('rejects %s with 400', async (_label, body) => {
      await link(body).expect(400);
    });
  });

  describe('POST /sources/:id/index', () => {
    it('re-reads a linked repository or documentation folder', async () => {
      const codeName = unique('alpha');
      repository(codeName);
      const code = await linkRepository(codeName);
      const docsName = unique('docs');
      writeFiles(join(box.root, docsName), { 'a.md': '# A\n\n## B\n\ntext\n' });
      const docs = (
        await link({
          kind: 'document_collection',
          root: rootId,
          path: docsName,
        }).expect(201)
      ).body as DocumentCollectionResponse;

      const codeJob = await reindex(code.id);
      const docsJob = await reindex(docs.id, 'document-collections');

      expect(codeJob.job.status).toBe('succeeded');
      expect(docsJob.job.status).toBe('succeeded');
      expect((await chunksOf(code.id)).length).toBeGreaterThan(0);
    });

    it('answers 404 for an unknown source and 409 while a job is active', async () => {
      const name = unique('alpha');
      repository(name);
      const source = await linkRepository(name);
      await api().post(`/sources/${faker.string.uuid()}/index`).expect(404);
      await api().post('/sources/not-a-uuid/index').expect(400);

      const release = blockEmbeddings();
      await api().post(`/sources/${source.id}/index`).expect(202);
      await api().post(`/sources/${source.id}/index`).expect(409);
      release();
      await runner().whenIdle();
    });

    it('neither parses nor embeds unchanged files again', async () => {
      const name = unique('alpha');
      repository(name);
      const source = await linkRepository(name);
      await reindex(source.id);
      const embeddedBefore = embeddedCount();
      expect(embeddedBefore).toBeGreaterThan(0);

      await reindex(source.id);

      expect(embeddedCount()).toBe(embeddedBefore);
    });

    it('embeds only the files whose content changed', async () => {
      const name = unique('alpha');
      const path = repository(name);
      const source = await linkRepository(name);
      await reindex(source.id);
      const before = await chunksOf(source.id);
      embedBatch.mockClear();

      writeFiles(path, {
        'src/b.ts': 'export function beta(): number {\n  return 22;\n}\n',
      });
      await reindex(source.id);

      expect(embeddedCount()).toBeGreaterThan(0);
      const after = await chunksOf(source.id);
      const keptHashes = new Set(
        before
          .filter((chunk) => chunk.startLine !== null)
          .map((chunk) => chunk.chunkHash),
      );
      expect(after.some((chunk) => keptHashes.has(chunk.chunkHash))).toBe(true);
    });
  });

  describe('files that are gone', () => {
    it('deletes the index of a removed file and lists it, by path, in the job only', async () => {
      const name = unique('alpha');
      const path = repository(name);
      const source = await linkRepository(name);
      await reindex(source.id);
      expect(await filesOf(source.id)).toHaveLength(2);
      const messages: unknown[] = [];
      for (const method of ['log', 'warn', 'error', 'debug'] as const) {
        jest
          .spyOn(Logger.prototype, method)
          .mockImplementation((...args: unknown[]) => void messages.push(args));
      }

      rmSync(join(path, 'src', 'b.ts'));
      const { job, issues } = await reindex(source.id);

      expect(job.status).toBe('succeeded');
      expect(issues).toEqual([
        { relativePath: 'src/b.ts', status: 'removed', reason: 'removed' },
      ]);
      expect((await filesOf(source.id)).map((f) => f.relativePath)).toEqual([
        'src/a.ts',
      ]);
      const stored = await chunksOf(source.id);
      expect(stored.length).toBeGreaterThan(0);
      expect(stored.every((chunk) => chunk.content.includes('alpha'))).toBe(
        true,
      );
      assertNotLeaked(messages, 'src/b.ts', 'b.ts');

      const next = await reindex(source.id);
      expect(next.issues).toEqual([]);
    });

    it('fails with source-unavailable and removes nothing when the folder is gone', async () => {
      const name = unique('alpha');
      const path = repository(name);
      const source = await linkRepository(name);
      await reindex(source.id);
      const chunksBefore = (await chunksOf(source.id)).length;

      rmSync(path, { recursive: true, force: true });
      const { job, issues } = await reindex(source.id);

      expect(job.status).toBe('failed');
      expect(job.errorSummary).toMatch(/^source-unavailable/);
      assertNotLeaked(job, box.path, path);
      expect(issues.filter((issue) => issue.status === 'removed')).toEqual([]);
      expect(await filesOf(source.id)).toHaveLength(2);
      expect(await chunksOf(source.id)).toHaveLength(chunksBefore);
    });
  });

  describe('PUT /sources/:id/location', () => {
    it('points the source at a moved folder and keeps unchanged vectors', async () => {
      const name = unique('alpha');
      const path = repository(name);
      const source = await linkRepository(name);
      await reindex(source.id);
      const before = await chunksOf(source.id);
      const moved = unique('moved');
      renameSync(path, join(box.root, moved));
      embedBatch.mockClear();

      const response = await api()
        .put(`/sources/${source.id}/location`)
        .send({ root: rootId, path: moved })
        .expect(200);
      const { job } = await reindex(source.id);

      expect(response.body).toMatchObject({
        id: source.id,
        projectId,
        relativePath: moved,
      });
      assertNotLeaked(response.body, box.path);
      expect(job.status).toBe('succeeded');
      expect(embeddedCount()).toBe(0);
      const after = await chunksOf(source.id);
      expect(after.map((chunk) => chunk.id).sort()).toEqual(
        before.map((chunk) => chunk.id).sort(),
      );
    });

    it('refuses an upload source, a folder linked elsewhere, and unsafe folders', async () => {
      const name = unique('alpha');
      repository(name);
      const source = await linkRepository(name);
      const otherName = unique('beta');
      repository(otherName);
      await linkRepository(otherName);
      const upload = await sourceFactory.create(
        {
          projectId,
          kind: 'document_collection',
          origin: 'upload',
          canonicalPath: null,
        },
        { transient: { db: handle.db } },
      );
      const put = (id: string, body: object) =>
        api().put(`/sources/${id}/location`).send(body);

      await put(upload.id, { root: rootId, path: name }).expect(400);
      await put(source.id, { root: rootId, path: otherName }).expect(409);
      const traversal = await put(source.id, {
        root: rootId,
        path: '../outside',
      }).expect(400);
      expect(traversal.body.message).toBe(REFUSAL);
      await put(source.id, { root: 'nope', path: name }).expect(400);
      await put(faker.string.uuid(), { root: rootId, path: name }).expect(404);
      await put(source.id, { path: name }).expect(400);
    });

    it('refuses while an index job is active', async () => {
      const name = unique('alpha');
      repository(name);
      const source = await linkRepository(name);
      const other = unique('other');
      repository(other);
      const release = blockEmbeddings();
      await api().post(`/sources/${source.id}/index`).expect(202);

      await api()
        .put(`/sources/${source.id}/location`)
        .send({ root: rootId, path: other })
        .expect(409);

      release();
      await runner().whenIdle();
    });
  });

  describe('POST /projects/:id/index', () => {
    it('queues one job per linked source and skips uploaded ones', async () => {
      const name = unique('alpha');
      repository(name);
      const code = await linkRepository(name);
      const upload = await sourceFactory.create(
        {
          projectId,
          kind: 'document_collection',
          origin: 'upload',
          canonicalPath: null,
        },
        { transient: { db: handle.db } },
      );

      const response = await api()
        .post(`/projects/${projectId}/index`)
        .expect(202);
      await runner().whenIdle();

      const body = response.body as ProjectSyncResponse;
      expect(body.started.map((job: IndexJobResponse) => job.sourceId)).toEqual(
        [code.id],
      );
      expect(body.alreadyActive).toEqual([]);
      expect(body.started.map((job) => job.sourceId)).not.toContain(upload.id);
    });

    it('answers 404 for an unknown project', async () => {
      await api().post(`/projects/${faker.string.uuid()}/index`).expect(404);
    });
  });
});
