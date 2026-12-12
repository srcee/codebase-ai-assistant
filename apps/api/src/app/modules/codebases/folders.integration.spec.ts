import { mkdirSync, writeFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type {
  FolderListingResponse,
  FolderRootsResponse,
} from '@codebase-ai/contracts';
import {
  createSandbox,
  linkDirectory,
  makeGitRepository,
  type Sandbox,
  testConfig,
} from '@codebase-ai/server-testing';
import { assertNotLeaked, faker } from '@codebase-ai/shared-testing';
import { authorizedAgent } from '../../../testing/authorized-agent';
import { createTestApp } from '../../../testing/create-test-app';
import { MAX_FOLDER_ENTRIES } from './services/folder-browser.service';

const REFUSAL = 'Folder is not available.';

describe('folder browser API', () => {
  // Every test boots the whole app, which can take over 5s during a parallel coverage run.
  jest.setTimeout(30_000);

  let app: INestApplication;
  let box: Sandbox;
  let reposRoot: string;
  let docsRoot: string;
  let rootId: string;
  const secretName = `secret-${faker.string.alphanumeric(10)}`;

  const api = () => authorizedAgent(app);
  const roots = async () =>
    (
      (await api().get('/folders/roots').expect(200))
        .body as FolderRootsResponse
    ).roots;
  const list = (root: string, path?: string) =>
    api().get('/folders').query({ root, path });
  const listing = async (path?: string) =>
    (await list(rootId, path).expect(200)).body as FolderListingResponse;

  beforeAll(async () => {
    box = createSandbox('caa-folders-');
    reposRoot = join(box.path, 'repos');
    docsRoot = join(box.path, 'docs');
    makeGitRepository(reposRoot, 'app');
    mkdirSync(join(reposRoot, 'plain', 'nested'), { recursive: true });
    mkdirSync(join(reposRoot, '.hidden'), { recursive: true });
    mkdirSync(join(reposRoot, '.ssh'), { recursive: true });
    mkdirSync(join(reposRoot, 'credentials'), { recursive: true });
    writeFileSync(join(reposRoot, 'readme.md'), 'a file, not a folder');
    mkdirSync(join(docsRoot, 'specs'), { recursive: true });
    mkdirSync(join(box.outside, secretName), { recursive: true });
    linkDirectory(join(box.outside, secretName), join(reposRoot, 'escape'));
    mkdirSync(join(reposRoot, 'many'), { recursive: true });
    for (let index = 0; index < MAX_FOLDER_ENTRIES + 5; index++) {
      mkdirSync(
        join(reposRoot, 'many', `folder-${String(index).padStart(4, '0')}`),
      );
    }

    app = await createTestApp({
      config: testConfig({
        ALLOWED_REPO_ROOTS: reposRoot,
        ALLOWED_DOCUMENT_ROOTS: [docsRoot, reposRoot].join(delimiter),
      }),
    });
    rootId = (await roots()).find((root) => root.label === 'repos')?.id ?? '';
  });

  afterAll(async () => {
    await app?.close();
    box?.dispose();
  });

  describe('GET /folders/roots', () => {
    it('lists each allowed root once, with an id and a label and no absolute path', async () => {
      const response = await api().get('/folders/roots').expect(200);
      const body = response.body as FolderRootsResponse;

      expect(body.roots.map((root) => root.label).sort()).toEqual([
        'docs',
        'repos',
      ]);
      for (const root of body.roots) {
        expect(Object.keys(root).sort()).toEqual(['id', 'label']);
      }
      assertNotLeaked(response.body, box.path, reposRoot, docsRoot);
    });

    it('requires the token', async () => {
      await request(app.getHttpServer()).get('/folders/roots').expect(401);
      await request(app.getHttpServer())
        .get('/folders')
        .query({ root: rootId })
        .expect(401);
    });
  });

  describe('GET /folders', () => {
    it('lists child folder names only, with a flag for .git', async () => {
      const body = await listing();

      expect(body.path).toBe('');
      expect(body.truncated).toBe(false);
      expect(body.folders.map((folder) => folder.name)).toEqual([
        'app',
        'many',
        'plain',
      ]);
      expect(body.folders.find((f) => f.name === 'app')?.containsGit).toBe(
        true,
      );
      expect(body.folders.find((f) => f.name === 'plain')?.containsGit).toBe(
        false,
      );
    });

    it('lists a nested folder by its relative path', async () => {
      const body = await listing('plain');
      expect(body.path).toBe('plain');
      expect(body.folders).toEqual([{ name: 'nested', containsGit: false }]);
      expect((await listing('plain/nested')).folders).toEqual([]);
    });

    it('leaves out hidden folders, secret-named folders, files, and links', async () => {
      const response = await list(rootId).expect(200);
      const names = (response.body as FolderListingResponse).folders.map(
        (folder) => folder.name,
      );

      for (const hidden of ['.hidden', '.ssh', 'credentials', 'escape']) {
        expect(names).not.toContain(hidden);
      }
      expect(names).not.toContain('readme.md');
      assertNotLeaked(response.body, box.path, secretName);
    });

    it('caps the number of entries and says so', async () => {
      const body = await listing('many');
      expect(body.folders).toHaveLength(MAX_FOLDER_ENTRIES);
      expect(body.truncated).toBe(true);
    });

    it('never reveals an absolute path in a listing', async () => {
      const response = await list(rootId, 'plain').expect(200);
      assertNotLeaked(response.body, box.path, reposRoot);
    });

    it.each([
      ['an unknown root', () => ['not-a-root', ''] as const],
      ['a traversal path', () => [rootId, '../outside'] as const],
      [
        'a nested traversal path',
        () => [rootId, 'plain/../../outside'] as const,
      ],
      ['an absolute path', () => [rootId, box.outside] as const],
      ['a drive path', () => [rootId, 'C:/Windows'] as const],
      ['a backslash path', () => [rootId, 'plain\\nested'] as const],
      ['a hidden folder', () => [rootId, '.hidden'] as const],
      ['a secret-named folder', () => [rootId, 'credentials'] as const],
      ['a missing folder', () => [rootId, 'missing'] as const],
      ['a file', () => [rootId, 'readme.md'] as const],
      ['a link out of the root', () => [rootId, 'escape'] as const],
    ])('refuses %s with one fixed message', async (_label, args) => {
      const [root, path] = args();
      const response = await list(root, path).expect(400);

      expect(response.body.message).toBe(REFUSAL);
      assertNotLeaked(response.body, box.path, secretName, 'escape');
    });

    it('refuses a missing or oversized query', async () => {
      await api().get('/folders').expect(400);
      await list(rootId, 'a'.repeat(5000)).expect(400);
    });
  });
});
