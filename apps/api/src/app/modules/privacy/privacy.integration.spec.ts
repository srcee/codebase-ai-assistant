import { Logger, type INestApplication } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import type { ProjectResponse } from '@codebase-ai/contracts';
import {
  DatabaseService,
  type DatabaseHandle,
  schema,
} from '@codebase-ai/server-database';
import {
  DATABASE_SETUP_TIMEOUT_MS,
  describeWithDatabase,
  prepareDedicatedDatabase,
  projectFactory,
  sourceFactory,
} from '@codebase-ai/server-database/testing';
import { testConfig } from '@codebase-ai/server-testing';
import { assertNotLeaked, faker } from '@codebase-ai/shared-testing';
import { authorizedAgent } from '../../../testing/authorized-agent';
import { createTestApp } from '../../../testing/create-test-app';
import { DisclosurePolicyService } from './services/disclosure-policy.service';

const { projects } = schema;

describeWithDatabase('project privacy modes', (baseUrl) => {
  let app: INestApplication;
  let handle: DatabaseHandle;

  const api = () => authorizedAgent(app);
  const dbOptions = () => ({ transient: { db: handle.db } });
  const policy = () => app.get(DisclosurePolicyService);
  const setMode = (id: string, body: object) =>
    api().put(`/projects/${id}/privacy-mode`).send(body);
  const stored = async (id: string) =>
    (await handle.db.select().from(projects).where(eq(projects.id, id)))[0];
  const newProject = (values: Partial<typeof projects.$inferInsert> = {}) =>
    projectFactory.create(values, dbOptions());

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
    await handle.db.delete(projects);
  });

  afterAll(async () => {
    await app?.close();
    await handle?.pool.end();
  });

  describe('PUT /projects/:id/privacy-mode', () => {
    it('makes a project public when the name is confirmed', async () => {
      const project = await newProject();

      const response = await setMode(project.id, {
        mode: 'shareable',
        confirmName: project.name,
      }).expect(200);

      expect(response.body).toMatchObject({
        id: project.id,
        privacyMode: 'shareable',
        privacyModeChangedAt: expect.any(String),
      });
      const row = await stored(project.id);
      expect(row.privacyMode).toBe('shareable');
      expect(row.privacyModeChangedAt).toBeInstanceOf(Date);
      const fetched = await api().get(`/projects/${project.id}`).expect(200);
      expect(fetched.body.privacyMode).toBe('shareable');
    });

    it.each([
      ['no confirmName', () => ({ mode: 'shareable' })],
      ['an empty confirmName', () => ({ mode: 'shareable', confirmName: '' })],
    ])(
      'rejects shareable with %s and keeps the project private',
      async (_label, body) => {
        const project = await newProject();
        await setMode(project.id, body()).expect(400);
        expect((await stored(project.id)).privacyMode).toBe('local');
      },
    );

    it.each([
      ['another name', (name: string) => `${name}-other`],
      ['a different case', (name: string) => name.toUpperCase()],
      ['surrounding spaces', (name: string) => ` ${name} `],
    ])('rejects shareable with %s', async (_label, confirm) => {
      const project = await newProject({
        name: `Mixed-${faker.string.alpha(6)}`,
      });
      await setMode(project.id, {
        mode: 'shareable',
        confirmName: confirm(project.name),
      }).expect(400);
      const row = await stored(project.id);
      expect(row.privacyMode).toBe('local');
      expect(row.privacyModeChangedAt).toBeNull();
    });

    it('changes back to private without a confirmation', async () => {
      const project = await newProject({ privacyMode: 'shareable' });
      const response = await setMode(project.id, { mode: 'local' }).expect(200);
      expect(response.body).toMatchObject({
        id: project.id,
        privacyMode: 'local',
        privacyModeChangedAt: expect.any(String),
      });
      expect((await stored(project.id)).privacyMode).toBe('local');
    });

    it('keeps the change time when the mode is already set', async () => {
      const project = await newProject();
      const body = { mode: 'shareable', confirmName: project.name };
      const first = (await setMode(project.id, body).expect(200))
        .body as ProjectResponse;
      const second = (await setMode(project.id, body).expect(200))
        .body as ProjectResponse;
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
      const project = await newProject();
      await setMode(project.id, body).expect(400);
    });

    it('no longer exists on sources', async () => {
      const source = await sourceFactory.create({}, dbOptions());
      await api()
        .put(`/sources/${source.id}/privacy-mode`)
        .send({ mode: 'local' })
        .expect(404);
    });

    it('logs the id and both modes, never the name', async () => {
      const lines: string[] = [];
      jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(
          (message: unknown) => void lines.push(String(message)),
        );
      const project = await newProject();

      await setMode(project.id, {
        mode: 'shareable',
        confirmName: project.name,
      }).expect(200);

      expect(lines).toContain(
        `Project privacy mode changed id=${project.id} from=local to=shareable`,
      );
      assertNotLeaked(lines, project.name);
    });
  });

  describe('DisclosurePolicyService', () => {
    it('lets only sources of public projects through and counts the rest', async () => {
      const publicProject = await newProject({ privacyMode: 'shareable' });
      const privateProject = await newProject();
      const shareable = await sourceFactory.create(
        { projectId: publicProject.id },
        dbOptions(),
      );
      const local = await sourceFactory.create(
        { projectId: privateProject.id },
        dbOptions(),
      );

      const result = await policy().disclosableSources('external_client', [
        shareable.id,
        local.id,
      ]);

      expect(result).toEqual({ sourceIds: [shareable.id], excludedCount: 1 });
    });

    it('excludes unknown ids', async () => {
      const publicProject = await newProject({ privacyMode: 'shareable' });
      const shareable = await sourceFactory.create(
        { projectId: publicProject.id },
        dbOptions(),
      );
      const unknown = faker.string.uuid();

      const result = await policy().disclosableSources('external_client', [
        shareable.id,
        unknown,
      ]);

      expect(result).toEqual({ sourceIds: [shareable.id], excludedCount: 1 });
    });

    it('excludes every source on the next call after its project is made private', async () => {
      const project = await newProject();
      const source = await sourceFactory.create(
        { projectId: project.id },
        dbOptions(),
      );
      await setMode(project.id, {
        mode: 'shareable',
        confirmName: project.name,
      }).expect(200);
      await expect(
        policy().disclosableSources('external_client', [source.id]),
      ).resolves.toEqual({ sourceIds: [source.id], excludedCount: 0 });

      await setMode(project.id, { mode: 'local' }).expect(200);

      await expect(
        policy().disclosableSources('external_client', [source.id]),
      ).resolves.toEqual({ sourceIds: [], excludedCount: 1 });
    });

    it('lists public projects only', async () => {
      const publicProject = await newProject({ privacyMode: 'shareable' });
      await newProject();

      await expect(
        policy().disclosableProjects('external_client'),
      ).resolves.toEqual([{ id: publicProject.id, name: publicProject.name }]);
    });

    it('discloses nothing while the switch is off, even for public projects', async () => {
      const publicProject = await newProject({ privacyMode: 'shareable' });
      const source = await sourceFactory.create(
        { projectId: publicProject.id },
        dbOptions(),
      );
      const disabled = new DisclosurePolicyService(
        app.get(DatabaseService),
        testConfig(),
      );

      await expect(
        disabled.disclosableSources('external_client', [source.id]),
      ).resolves.toEqual({ sourceIds: [], excludedCount: 1 });
      await expect(
        disabled.disclosableProjects('external_client'),
      ).resolves.toEqual([]);
    });
  });
});
