import { Logger, type INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { SourcePrivacyResponse } from '@codebase-ai/contracts';
import {
  DatabaseService,
  type DatabaseHandle,
  schema,
} from '@codebase-ai/server-database';
import {
  DATABASE_SETUP_TIMEOUT_MS,
  describeWithDatabase,
  folderCollectionFactory,
  prepareDedicatedDatabase,
  sourceFactory,
} from '@codebase-ai/server-database/testing';
import { testConfig } from '@codebase-ai/server-testing';
import { assertNotLeaked, faker } from '@codebase-ai/shared-testing';
import { authorizedAgent } from '../../../testing/authorized-agent';
import { createTestApp } from '../../../testing/create-test-app';
import { DisclosurePolicyService } from './services/disclosure-policy.service';

const { sources } = schema;

describeWithDatabase('privacy modes', (baseUrl) => {
  let app: INestApplication;
  let handle: DatabaseHandle;

  const api = () => authorizedAgent(app);
  const dbOptions = () => ({ transient: { db: handle.db } });
  const policy = () => app.get(DisclosurePolicyService);
  const setMode = (id: string, body: object) =>
    api().put(`/sources/${id}/privacy-mode`).send(body);
  const modeOf = async (id: string) =>
    (await handle.db.select().from(sources).where(eq(sources.id, id)))[0];

  beforeAll(async () => {
    const prepared = await prepareDedicatedDatabase(baseUrl, 'privacy');
    handle = prepared.handle;
    app = await createTestApp({
      config: testConfig({
        DATABASE_URL: prepared.url,
        EXTERNAL_DISCLOSURE_ENABLED: 'true',
      }),
    });
  }, DATABASE_SETUP_TIMEOUT_MS);

  afterEach(async () => {
    jest.restoreAllMocks();
    await handle.db.delete(sources);
  });

  afterAll(async () => {
    await app?.close();
    await handle?.pool.end();
  });

  describe('PUT /sources/:id/privacy-mode', () => {
    it('makes a source shareable when the name is confirmed', async () => {
      const source = await sourceFactory.create({}, dbOptions());

      const response = await setMode(source.id, {
        mode: 'shareable',
        confirmName: source.name,
      }).expect(200);

      expect(response.body).toEqual({
        id: source.id,
        privacyMode: 'shareable',
        privacyModeChangedAt: expect.any(String),
      });
      const stored = await modeOf(source.id);
      expect(stored.privacyMode).toBe('shareable');
      expect(stored.privacyModeChangedAt).toBeInstanceOf(Date);
      const listed = await api().get(`/codebases/${source.id}`).expect(200);
      expect(listed.body.privacyMode).toBe('shareable');
    });

    it('works for document collections', async () => {
      const collection = await folderCollectionFactory.create({}, dbOptions());
      await setMode(collection.id, {
        mode: 'shareable',
        confirmName: collection.name,
      }).expect(200);
      const response = await api()
        .get(`/document-collections/${collection.id}`)
        .expect(200);
      expect(response.body.privacyMode).toBe('shareable');
    });

    it.each([
      ['no confirmName', () => ({ mode: 'shareable' })],
      ['an empty confirmName', () => ({ mode: 'shareable', confirmName: '' })],
    ])(
      'rejects shareable with %s and keeps the source local',
      async (_l, body) => {
        const source = await sourceFactory.create({}, dbOptions());
        await setMode(source.id, body()).expect(400);
        expect((await modeOf(source.id)).privacyMode).toBe('local');
      },
    );

    it.each([
      ['another name', (name: string) => `${name}-other`],
      ['a different case', (name: string) => name.toUpperCase()],
      ['surrounding spaces', (name: string) => ` ${name} `],
    ])('rejects shareable with %s', async (_label, confirm) => {
      const source = await sourceFactory.create(
        { name: `Mixed-${faker.string.alpha(6)}` },
        dbOptions(),
      );
      await setMode(source.id, {
        mode: 'shareable',
        confirmName: confirm(source.name),
      }).expect(400);
      const stored = await modeOf(source.id);
      expect(stored.privacyMode).toBe('local');
      expect(stored.privacyModeChangedAt).toBeNull();
    });

    it('changes back to local without a confirmation', async () => {
      const source = await sourceFactory.create(
        { privacyMode: 'shareable' },
        dbOptions(),
      );
      const response = await setMode(source.id, { mode: 'local' }).expect(200);
      expect(response.body).toMatchObject({
        id: source.id,
        privacyMode: 'local',
        privacyModeChangedAt: expect.any(String),
      });
      expect((await modeOf(source.id)).privacyMode).toBe('local');
    });

    it('keeps the change time when the mode is already set', async () => {
      const source = await sourceFactory.create({}, dbOptions());
      const body = { mode: 'shareable', confirmName: source.name };
      const first = (await setMode(source.id, body).expect(200))
        .body as SourcePrivacyResponse;
      const second = (await setMode(source.id, body).expect(200))
        .body as SourcePrivacyResponse;
      expect(second.privacyModeChangedAt).toBe(first.privacyModeChangedAt);
    });

    it('returns 404 for an unknown id and 400 for a malformed one', async () => {
      await setMode(faker.string.uuid(), { mode: 'local' }).expect(404);
      await setMode('not-a-uuid', { mode: 'local' }).expect(400);
    });

    it.each([
      ['no mode', {}],
      ['an unknown mode', { mode: 'public' }],
      ['an unknown field', { mode: 'local', extra: true }],
    ])('rejects %s', async (_label, body) => {
      const source = await sourceFactory.create({}, dbOptions());
      await setMode(source.id, body).expect(400);
    });

    it('logs the id and both modes, never the name', async () => {
      const lines: string[] = [];
      jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(
          (message: unknown) => void lines.push(String(message)),
        );
      const source = await sourceFactory.create({}, dbOptions());

      await setMode(source.id, {
        mode: 'shareable',
        confirmName: source.name,
      }).expect(200);

      expect(lines).toContain(
        `Source privacy mode changed id=${source.id} from=local to=shareable`,
      );
      assertNotLeaked(lines, source.name);
    });
  });

  describe('DisclosurePolicyService', () => {
    it('lets only shareable sources through and counts the rest', async () => {
      const shareable = await sourceFactory.create(
        { privacyMode: 'shareable' },
        dbOptions(),
      );
      const local = await sourceFactory.create({}, dbOptions());

      const result = await policy().disclosableSources('external_client', [
        shareable.id,
        local.id,
      ]);

      expect(result).toEqual({ sourceIds: [shareable.id], excludedCount: 1 });
    });

    it('excludes unknown ids', async () => {
      const shareable = await sourceFactory.create(
        { privacyMode: 'shareable' },
        dbOptions(),
      );
      const unknown = faker.string.uuid();

      const result = await policy().disclosableSources('external_client', [
        shareable.id,
        unknown,
      ]);

      expect(result).toEqual({ sourceIds: [shareable.id], excludedCount: 1 });
    });

    it('excludes a source on the next call after it is made local', async () => {
      const source = await sourceFactory.create({}, dbOptions());
      await setMode(source.id, {
        mode: 'shareable',
        confirmName: source.name,
      }).expect(200);
      await expect(
        policy().disclosableSources('external_client', [source.id]),
      ).resolves.toEqual({ sourceIds: [source.id], excludedCount: 0 });

      await setMode(source.id, { mode: 'local' }).expect(200);

      await expect(
        policy().disclosableSources('external_client', [source.id]),
      ).resolves.toEqual({ sourceIds: [], excludedCount: 1 });
    });

    it('discloses nothing while the switch is off, even for shareable sources', async () => {
      const shareable = await sourceFactory.create(
        { privacyMode: 'shareable' },
        dbOptions(),
      );
      const disabled = new DisclosurePolicyService(
        app.get(DatabaseService),
        testConfig(),
      );

      await expect(
        disabled.disclosableSources('external_client', [shareable.id]),
      ).resolves.toEqual({ sourceIds: [], excludedCount: 1 });
    });
  });
});
