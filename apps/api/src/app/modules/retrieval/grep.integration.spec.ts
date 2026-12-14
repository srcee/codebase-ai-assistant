import type { INestApplication } from '@nestjs/common';
import type { GrepResponse, PrivacyMode } from '@codebase-ai/contracts';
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
  faker,
} from '@codebase-ai/shared-testing';
import { authorizedAgent } from '../../../testing/authorized-agent';
import { createTestApp } from '../../../testing/create-test-app';
import { EMBEDDING_PORT } from '../inference/types/embedding-port';
import { INVALID_PATTERN_MESSAGE } from './constants/grep-messages';
import { NOT_SHAREABLE_MESSAGE } from './services/external-scope.service';

const { projects } = schema;

const NEEDLE = 'computeInvoiceTotal';

interface SeedChunk {
  startLine: number;
  content: string;
}

describeWithDatabase('grep route', (baseUrl) => {
  let app: INestApplication;
  let handle: DatabaseHandle;

  const create = () => ({ transient: { db: handle.db } });
  const grep = (body: object) =>
    authorizedAgent(app).post('/retrieve/grep').send(body);
  const search = async (body: object): Promise<GrepResponse> =>
    (await grep(body).expect(200)).body as GrepResponse;

  const newProject = (mode: PrivacyMode = 'shareable') =>
    projectFactory.create(
      { privacyMode: mode, name: `${mode}-${faker.string.alphanumeric(10)}` },
      create(),
    );

  const newSource = async (projectId: string) =>
    sourceFactory.create(
      { projectId, name: `source-${faker.string.alphanumeric(10)}` },
      create(),
    );

  const seedFile = async (
    sourceId: string,
    relativePath: string,
    chunks: SeedChunk[],
    status = 'indexed',
  ) => {
    const file = await sourceFileFactory.create(
      { sourceId, relativePath, status },
      create(),
    );
    for (const { startLine, content } of chunks) {
      const lineCount = content.split('\n').length;
      await chunkFactory.create(
        {
          sourceId,
          fileId: file.id,
          title: null,
          content,
          startLine,
          endLine: startLine + lineCount - 1,
          locator: {
            kind: 'lines',
            startLine,
            endLine: startLine + lineCount - 1,
          },
          embedding: axisVector(0),
        },
        create(),
      );
    }
  };

  /** A shareable project with one code repository holding a small, known set of files. */
  const seedRepository = async () => {
    const project = await newProject();
    const source = await newSource(project.id);
    await seedFile(source.id, 'src/invoice.ts', [
      {
        startLine: 1,
        content: `import { x } from './x';\nconst total = ${NEEDLE}();\nexport default total;`,
      },
      // Overlaps the first chunk on lines 2 and 3, as line windows do.
      {
        startLine: 2,
        content: `const total = ${NEEDLE}();\nexport default total;\nconst unrelated = 1;`,
      },
    ]);
    await seedFile(source.id, 'src/other.ts', [
      {
        startLine: 10,
        content: `// the ${NEEDLE.toUpperCase()} helper\nconst a = 1;`,
      },
    ]);
    await seedFile(source.id, 'frontend/i18n/en.json', [
      { startLine: 1, content: '{\n  "priorityFilter": "Priority"\n}' },
    ]);
    await seedFile(source.id, 'frontend/i18n/de.json', [
      { startLine: 1, content: '{\n  "other": "Anderes"\n}' },
    ]);
    await seedFile(source.id, 'node_modules', [], 'skipped');
    await seedFile(source.id, 'src/broken.ts', [], 'failed');
    return { project, source };
  };

  beforeAll(async () => {
    const prepared = await prepareDedicatedDatabase(baseUrl, 'grep');
    handle = prepared.handle;
    app = await createTestApp({
      config: testConfig({
        DATABASE_URL: prepared.url,
        EXTERNAL_DISCLOSURE_ENABLED: 'true',
      }),
      overrides: [
        {
          provide: EMBEDDING_PORT,
          useValue: { embedBatch: async () => [] },
        },
      ],
    });
  }, DATABASE_SETUP_TIMEOUT_MS);

  afterEach(async () => {
    await handle.db.delete(projects);
  });

  afterAll(async () => {
    await app?.close();
    await handle?.pool.end();
  });

  describe('exact mode', () => {
    it('finds every line once, with its file line number, even where chunks overlap', async () => {
      const { project, source } = await seedRepository();

      const response = await search({ pattern: NEEDLE });

      expect(response.matches).toEqual([
        {
          projectId: project.id,
          projectName: project.name,
          sourceId: source.id,
          sourceName: source.name,
          relativePath: 'src/invoice.ts',
          line: 2,
          text: `const total = ${NEEDLE}();`,
        },
        expect.objectContaining({ relativePath: 'src/other.ts', line: 10 }),
      ]);
      expect(response).toMatchObject({
        totalHits: 2,
        fileCount: 2,
        truncated: false,
      });
      expect(
        response.files.map((file) => [file.relativePath, file.hits]),
      ).toEqual([
        ['src/invoice.ts', 1],
        ['src/other.ts', 1],
      ]);
    });

    it('ignores case unless asked, and treats the pattern as plain text', async () => {
      await seedRepository();

      const insensitive = await search({ pattern: NEEDLE.toLowerCase() });
      const sensitive = await search({
        pattern: NEEDLE.toLowerCase(),
        caseSensitive: true,
      });
      const symbols = await search({ pattern: '"priorityFilter": "' });
      const wildcard = await search({ pattern: 'compute.*Total' });

      expect(insensitive.totalHits).toBe(2);
      expect(sensitive.totalHits).toBe(0);
      expect(symbols.totalHits).toBe(1);
      expect(wildcard.totalHits).toBe(0);
    });
  });

  describe('word mode', () => {
    it('matches whole words only', async () => {
      await seedRepository();

      const whole = await search({ pattern: 'total', mode: 'word' });
      const inside = await search({
        pattern: 'Total',
        mode: 'word',
        caseSensitive: true,
      });

      expect(whole.matches.map((match) => match.line)).toEqual([2, 3]);
      expect(inside.totalHits).toBe(0);
    });
  });

  describe('regex mode', () => {
    it('uses the PostgreSQL pattern and anchors on a line', async () => {
      await seedRepository();

      const anchored = await search({
        pattern: '^export default',
        mode: 'regex',
      });
      const pattern = await search({
        pattern: 'compute\\w+Total\\(',
        mode: 'regex',
        caseSensitive: true,
      });

      expect(anchored.matches.map((match) => match.line)).toEqual([3]);
      expect(pattern.totalHits).toBe(1);
    });

    it('answers 400 with a fixed message that does not echo an invalid pattern', async () => {
      await seedRepository();
      const pattern = `(${CANARY_LOCAL_SOURCE}`;

      const response = await grep({ pattern, mode: 'regex' }).expect(400);

      expect(response.body.message).toBe(INVALID_PATTERN_MESSAGE);
      assertNotLeaked(response.body, pattern, CANARY_LOCAL_SOURCE);
    });
  });

  describe('pathGlob', () => {
    it('lists every matching indexed file, so a file without a hit shows the pattern is missing there', async () => {
      await seedRepository();

      const response = await search({
        pattern: 'priorityFilter',
        pathGlob: '**/i18n/*.json',
      });

      expect(response.totalHits).toBe(1);
      expect(response.fileCount).toBe(1);
      expect(response.searchedFiles).toBe(2);
      expect(
        response.files.map((file) => [file.relativePath, file.hits]),
      ).toEqual([
        ['frontend/i18n/en.json', 1],
        ['frontend/i18n/de.json', 0],
      ]);
    });

    it('lets a glob without a slash match the file name at any depth', async () => {
      await seedRepository();

      const response = await search({
        pattern: 'Priority',
        pathGlob: 'en.json',
      });

      expect(response.matches.map((match) => match.relativePath)).toEqual([
        'frontend/i18n/en.json',
      ]);
    });
  });

  describe('coverage', () => {
    it('states how many files were searched, skipped, and failed', async () => {
      await seedRepository();

      const response = await search({ pattern: 'nothing-matches-this' });

      expect(response).toMatchObject({
        matches: [],
        totalHits: 0,
        fileCount: 0,
        truncated: false,
        files: [],
        searchedFiles: 4,
        skippedPaths: 1,
        failedFiles: 1,
      });
    });

    it('caps the listed hits but still counts all of them', async () => {
      const project = await newProject();
      const source = await newSource(project.id);
      const content = Array.from({ length: 600 }, (_, i) => `needle ${i}`).join(
        '\n',
      );
      await seedFile(source.id, 'src/long.txt', [{ startLine: 1, content }]);

      const response = await search({ pattern: 'needle', mode: 'word' });

      expect(response.totalHits).toBe(600);
      expect(response.matches).toHaveLength(500);
      expect(response.truncated).toBe(true);
      expect(response.matches[499].line).toBe(500);
    });

    it('cuts a long line', async () => {
      const project = await newProject();
      const source = await newSource(project.id);
      await seedFile(source.id, 'src/wide.ts', [
        { startLine: 1, content: `${'x'.repeat(400)}needle` },
      ]);

      const response = await search({ pattern: 'needle' });

      expect(response.matches[0].text).toHaveLength(300);
    });
  });

  describe('scope', () => {
    it('searches only code repositories, not document collections or other kinds of chunk', async () => {
      const project = await newProject();
      const collection = await folderCollectionFactory.create(
        { projectId: project.id, name: `docs-${faker.string.alphanumeric(8)}` },
        create(),
      );
      await seedFile(collection.id, 'notes.md', [
        { startLine: 1, content: `${NEEDLE} in a document` },
      ]);

      const response = await search({ pattern: NEEDLE });

      expect(response).toMatchObject({ totalHits: 0, searchedFiles: 0 });
    });

    it('narrows to the named sources of a project', async () => {
      const { project, source } = await seedRepository();
      const other = await newSource(project.id);
      await seedFile(other.id, 'src/copy.ts', [
        { startLine: 1, content: `${NEEDLE}();` },
      ]);

      const narrowed = await search({
        pattern: NEEDLE,
        projectId: project.id,
        sourceIds: [other.id],
      });
      const all = await search({ pattern: NEEDLE, projectId: project.id });

      expect(narrowed.matches.map((match) => match.sourceId)).toEqual([
        other.id,
      ]);
      expect(new Set(all.matches.map((match) => match.sourceId))).toEqual(
        new Set([source.id, other.id]),
      );
    });

    it('never reads a private project, whether it is named or not', async () => {
      const privateProject = await newProject('local');
      const privateSource = await newSource(privateProject.id);
      await seedFile(privateSource.id, 'src/secret.ts', [
        { startLine: 1, content: `const token = '${CANARY_LOCAL_SOURCE}';` },
      ]);

      const open = await grep({ pattern: CANARY_LOCAL_SOURCE }).expect(200);
      const named = await grep({
        pattern: CANARY_LOCAL_SOURCE,
        projectId: privateProject.id,
      }).expect(403);
      const sources = await grep({
        pattern: CANARY_LOCAL_SOURCE,
        projectId: privateProject.id,
        sourceIds: [privateSource.id],
      }).expect(403);

      expect((open.body as GrepResponse).totalHits).toBe(0);
      expect(named.body.message).toBe(NOT_SHAREABLE_MESSAGE);
      expect(sources.body.message).toBe(NOT_SHAREABLE_MESSAGE);
      assertNotLeaked(
        [open.body, named.body, sources.body],
        CANARY_LOCAL_SOURCE,
      );
    });
  });
});
