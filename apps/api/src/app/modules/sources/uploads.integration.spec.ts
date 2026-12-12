import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type {
  CodebaseResponse,
  DocumentCollectionResponse,
  FolderRootsResponse,
  LatestIndexJobResponse,
  ProjectResponse,
  UploadDocumentsResponse,
} from '@codebase-ai/contracts';
import { type DatabaseHandle, schema } from '@codebase-ai/server-database';
import {
  DATABASE_SETUP_TIMEOUT_MS,
  describeWithDatabase,
  prepareDedicatedDatabase,
} from '@codebase-ai/server-database/testing';
import {
  buildEmbeddingVectors,
  createSandbox,
  makeGitRepository,
  type Sandbox,
  testConfig,
  writeFiles,
} from '@codebase-ai/server-testing';
import {
  assertNotLeaked,
  CANARY_SECRET,
  faker,
} from '@codebase-ai/shared-testing';
import type { Test } from 'supertest';
import { authorizedAgent } from '../../../testing/authorized-agent';
import { createTestApp } from '../../../testing/create-test-app';
import { IndexJobRunnerService } from '../indexing/services/index-job-runner.service';
import { EMBEDDING_PORT } from '../inference/types/embedding-port';

const { chunks, documents, indexJobs, projects, sourceFiles } = schema;

const ALPHA = 'export function alpha(): number {\n  return 1;\n}\n';
const BETA = 'export function beta(): number {\n  return 2;\n}\n';
const MAX_CODE_BYTES = 1024;

interface UploadFile {
  path: string;
  content: string;
}

describeWithDatabase('uploaded sources', (baseUrl) => {
  let app: INestApplication;
  let handle: DatabaseHandle;
  let box: Sandbox;
  let dataDir: string;
  let projectId: string;
  let dimensions: number;
  let rootId: string;
  const embedBatch = jest.fn<Promise<number[][]>, [readonly string[]]>();

  const api = () => authorizedAgent(app);
  const runner = () => app.get(IndexJobRunnerService, { strict: false });
  const embeddedCount = () =>
    embedBatch.mock.calls.reduce((sum, [texts]) => sum + texts.length, 0);

  const addUpload = (kind: 'code_repository' | 'document_collection') =>
    api()
      .post(`/projects/${projectId}/sources`)
      .send({
        kind,
        origin: 'upload',
        name: `upload-${faker.string.alpha(6)}`,
      });
  const createCode = async (): Promise<CodebaseResponse> =>
    (await addUpload('code_repository').expect(201)).body as CodebaseResponse;

  const send = (
    id: string,
    files: readonly UploadFile[],
    query = 'complete=true',
  ): Test => {
    let request = api().post(`/sources/${id}/files?${query}`);
    for (const file of files) {
      request = request
        .field('path', file.path)
        .attach('file', Buffer.from(file.content), 'upload.bin');
    }
    return request;
  };

  const upload = async (
    id: string,
    files: readonly UploadFile[],
    query?: string,
  ): Promise<UploadDocumentsResponse> => {
    const response = (await send(id, files, query).expect(201))
      .body as UploadDocumentsResponse;
    await runner().whenIdle();
    return response;
  };

  const latest = async (id: string): Promise<LatestIndexJobResponse> =>
    (await api().get(`/codebases/${id}/index-jobs/latest`).expect(200))
      .body as LatestIndexJobResponse;

  const filesOf = (id: string) =>
    handle.db.select().from(documents).where(eq(documents.sourceId, id));
  const chunksOf = (id: string) =>
    handle.db.select().from(chunks).where(eq(chunks.sourceId, id));
  const jobsOf = (id: string) =>
    handle.db.select().from(indexJobs).where(eq(indexJobs.sourceId, id));
  const blobPath = (hash: string) =>
    join(dataDir, 'blobs', 'sha256', hash.slice(0, 2), hash);
  const shape = (rows: Awaited<ReturnType<typeof chunksOf>>) =>
    rows
      .map(
        (row) =>
          `${row.title}:${row.startLine}-${row.endLine}:${row.chunkHash}`,
      )
      .sort();

  beforeAll(async () => {
    box = createSandbox('caa-uploads-');
    mkdirSync(box.root, { recursive: true });
    dataDir = join(box.path, 'data');
    const prepared = await prepareDedicatedDatabase(baseUrl, 'source_uploads');
    handle = prepared.handle;
    const config = testConfig({
      DATABASE_URL: prepared.url,
      DATA_DIR: dataDir,
      ALLOWED_REPO_ROOTS: box.root,
      INGEST_MAX_FILE_BYTES: String(MAX_CODE_BYTES),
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
    projectId = (
      (await api().post('/projects').send({ name: 'Uploads' }).expect(201))
        .body as ProjectResponse
    ).id;
  });

  afterEach(async () => {
    await runner().whenIdle();
    await handle.db.delete(projects);
  });

  afterAll(async () => {
    await app?.close();
    await handle?.pool.end();
    box?.dispose();
  });

  describe('POST /projects/:id/sources with origin upload', () => {
    it('creates an empty upload source of either kind', async () => {
      const code = await addUpload('code_repository').expect(201);
      const docs = await addUpload('document_collection').expect(201);

      expect(code.body).toMatchObject({
        projectId,
        origin: 'upload',
        relativePath: null,
        status: 'registered',
      });
      expect(docs.body).toMatchObject({
        projectId,
        origin: 'upload',
        relativePath: null,
      });
      await api().get(`/codebases/${code.body.id}`).expect(200);
      await api().get(`/document-collections/${docs.body.id}`).expect(200);
    });

    it.each([
      ['no name', { kind: 'code_repository', origin: 'upload' }],
      [
        'a blank name',
        { kind: 'code_repository', origin: 'upload', name: ' ' },
      ],
      [
        'a folder location',
        {
          kind: 'code_repository',
          origin: 'upload',
          name: 'x',
          root: 'r',
          path: 'p',
        },
      ],
      [
        'an unknown origin',
        { kind: 'code_repository', origin: 'remote', name: 'x' },
      ],
      [
        'a privacy mode',
        {
          kind: 'code_repository',
          origin: 'upload',
          name: 'x',
          privacyMode: 'shareable',
        },
      ],
    ])('rejects %s with 400', async (_label, body) => {
      await api().post(`/projects/${projectId}/sources`).send(body).expect(400);
    });

    it('answers 404 for an unknown project', async () => {
      await api()
        .post(`/projects/${faker.string.uuid()}/sources`)
        .send({ kind: 'code_repository', origin: 'upload', name: 'x' })
        .expect(404);
    });
  });

  describe('POST /sources/:id/files', () => {
    it('starts no job for a batch and one job when the last batch says complete', async () => {
      const source = await createCode();

      const first = await upload(
        source.id,
        [{ path: 'src/a.ts', content: ALPHA }],
        'complete=false',
      );
      const second = await upload(
        source.id,
        [{ path: 'src/b.ts', content: BETA }],
        '',
      );
      expect(first.job).toBeNull();
      expect(second.job).toBeNull();
      expect(await jobsOf(source.id)).toEqual([]);

      const last = await upload(source.id, [
        { path: 'src/c.ts', content: 'export const c = 3;\n' },
      ]);

      expect(last.job).toMatchObject({ sourceId: source.id });
      expect(await jobsOf(source.id)).toHaveLength(1);
      expect(
        (await filesOf(source.id)).map((file) => file.logicalPath).sort(),
      ).toEqual(['src/a.ts', 'src/b.ts', 'src/c.ts']);
      const { job } = await latest(source.id);
      expect(job).toMatchObject({ status: 'succeeded', filesIndexed: 3 });
    });

    it('rejects an unknown complete value and a folder source', async () => {
      const source = await createCode();
      await send(
        source.id,
        [{ path: 'a.ts', content: ALPHA }],
        'complete=maybe',
      ).expect(400);

      const folder = join(
        box.root,
        `repo-${faker.string.alpha(6).toLowerCase()}`,
      );
      makeGitRepository(box.root, folder.split(/[\\/]/).pop() ?? '');
      const linked = (
        await api()
          .post(`/projects/${projectId}/sources`)
          .send({
            kind: 'code_repository',
            root: rootId,
            path: folder.split(/[\\/]/).pop(),
          })
          .expect(201)
      ).body as CodebaseResponse;
      await send(linked.id, [{ path: 'a.ts', content: ALPHA }]).expect(400);
      await send(faker.string.uuid(), [
        { path: 'a.ts', content: ALPHA },
      ]).expect(404);
    });

    it('chunks uploaded code exactly like the same folder linked on disk', async () => {
      const name = `repo-${faker.string.alpha(6).toLowerCase()}`;
      const path = makeGitRepository(box.root, name);
      writeFiles(path, { 'src/a.ts': ALPHA, 'src/b.ts': BETA });
      const linked = (
        await api()
          .post(`/projects/${projectId}/sources`)
          .send({ kind: 'code_repository', root: rootId, path: name })
          .expect(201)
      ).body as CodebaseResponse;
      await api().post(`/sources/${linked.id}/index`).expect(202);
      await runner().whenIdle();
      const uploaded = await createCode();

      await upload(uploaded.id, [
        { path: 'src/a.ts', content: ALPHA },
        { path: 'src/b.ts', content: BETA },
      ]);

      expect(shape(await chunksOf(uploaded.id))).toEqual(
        shape(await chunksOf(linked.id)),
      );
      const stored = await chunksOf(uploaded.id);
      expect(stored.map((chunk) => chunk.title)).toEqual(
        expect.arrayContaining(['alpha', 'beta']),
      );
      expect(stored.every((chunk) => chunk.contentKind === 'code')).toBe(true);
    });

    it('applies the exclusions, .gitignore rules, and limits of a linked folder and reports the skips', async () => {
      const source = await createCode();

      const response = await upload(source.id, [
        { path: 'src/a.ts', content: ALPHA },
        { path: '.gitignore', content: 'generated/\n*.tmp.ts\n' },
        { path: 'generated/out.ts', content: BETA },
        { path: 'src/scratch.tmp.ts', content: BETA },
        { path: 'node_modules/pkg/index.js', content: 'x' },
        { path: '.env', content: `TOKEN=${CANARY_SECRET}` },
        { path: 'src/big.ts', content: `// ${'x'.repeat(MAX_CODE_BYTES)}\n` },
        { path: 'assets/data.xyz', content: 'x' },
      ]);

      expect(response.skipped).toEqual(
        expect.arrayContaining([
          { logicalPath: 'node_modules/pkg/index.js', reason: 'excluded-path' },
          { logicalPath: '.env', reason: 'secret-filename' },
          { logicalPath: 'src/big.ts', reason: 'too-large' },
          { logicalPath: 'assets/data.xyz', reason: 'unsupported-extension' },
        ]),
      );
      const { job, issues } = await latest(source.id);
      expect(job.status).toBe('succeeded');
      expect(issues).toEqual(
        expect.arrayContaining([
          {
            relativePath: 'generated/out.ts',
            status: 'skipped',
            reason: 'gitignored',
          },
          {
            relativePath: 'src/scratch.tmp.ts',
            status: 'skipped',
            reason: 'gitignored',
          },
        ]),
      );
      const indexed = (await chunksOf(source.id)).map((chunk) => chunk.content);
      expect(indexed.every((content) => content.includes('alpha'))).toBe(true);
      assertNotLeaked([response, issues, indexed], CANARY_SECRET);
      expect(
        (await filesOf(source.id)).some((file) => file.logicalPath === '.env'),
      ).toBe(false);
    });

    it('replaces a file at the same path and leaves identical content alone', async () => {
      const source = await createCode();
      await upload(source.id, [
        { path: 'src/a.ts', content: ALPHA },
        { path: 'src/b.ts', content: BETA },
      ]);
      embedBatch.mockClear();

      const again = await upload(source.id, [
        { path: 'src/a.ts', content: ALPHA },
      ]);
      expect(again.unchanged).toHaveLength(1);
      expect(again.stored).toEqual([]);
      expect(embeddedCount()).toBe(0);

      const replaced = await upload(source.id, [
        { path: 'src/a.ts', content: ALPHA.replace('return 1', 'return 11') },
      ]);
      expect(replaced.stored).toHaveLength(1);
      expect(await filesOf(source.id)).toHaveLength(2);
      expect(embeddedCount()).toBeGreaterThan(0);
      expect(
        (await chunksOf(source.id)).some((chunk) =>
          chunk.content.includes('return 11'),
        ),
      ).toBe(true);
    });

    it('deletes a file with its index and its original', async () => {
      const source = await createCode();
      const stored = await upload(source.id, [
        { path: 'src/a.ts', content: ALPHA },
        { path: 'src/b.ts', content: BETA },
      ]);
      const target = stored.stored.find(
        (file) => file.logicalPath === 'src/b.ts',
      );
      const [row] = (await filesOf(source.id)).filter(
        (file) => file.id === target?.id,
      );
      expect(existsSync(blobPath(row.blobHash))).toBe(true);

      await api()
        .delete(`/sources/${source.id}/files/${target?.id}`)
        .expect(204);

      expect(
        (await filesOf(source.id)).map((file) => file.logicalPath),
      ).toEqual(['src/a.ts']);
      expect(
        (await chunksOf(source.id)).every((chunk) =>
          chunk.content.includes('alpha'),
        ),
      ).toBe(true);
      expect(
        (
          await handle.db
            .select()
            .from(sourceFiles)
            .where(eq(sourceFiles.sourceId, source.id))
        ).map((file) => file.relativePath),
      ).toEqual(['src/a.ts']);
      expect(existsSync(blobPath(row.blobHash))).toBe(false);
      await api()
        .delete(`/sources/${source.id}/files/${target?.id}`)
        .expect(404);
    });

    it.each([
      ['embedding identity', { embeddingModel: 'other-runtime/other-model' }],
      ['chunking version', { chunkingVersion: '0' }],
    ])(
      're-embeds an uploaded source from its stored originals when the %s changes',
      async (_label, change) => {
        const source = await createCode();
        await upload(source.id, [
          { path: 'src/a.ts', content: ALPHA },
          { path: 'src/b.ts', content: BETA },
        ]);
        const chunkCount = (await chunksOf(source.id)).length;
        await handle.db
          .update(sourceFiles)
          .set(change)
          .where(eq(sourceFiles.sourceId, source.id));
        await handle.db
          .update(chunks)
          .set(change)
          .where(eq(chunks.sourceId, source.id));
        embedBatch.mockClear();

        await api().post(`/sources/${source.id}/index`).expect(202);
        await runner().whenIdle();

        const { job } = await latest(source.id);
        expect(job).toMatchObject({ status: 'succeeded', filesIndexed: 2 });
        expect(embeddedCount()).toBe(chunkCount);
      },
    );

    it('indexes a documentation upload source through the same route', async () => {
      const docs = (await addUpload('document_collection').expect(201))
        .body as DocumentCollectionResponse;

      const response = await upload(docs.id, [
        {
          path: 'notes/readme.md',
          content: '# Notes\n\n## Roles\n\nA reviewer approves.\n',
        },
      ]);

      expect(response.job).toMatchObject({ sourceId: docs.id });
      expect(response.stored).toHaveLength(1);
    });
  });
});
