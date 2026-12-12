import { Logger, type INestApplication } from '@nestjs/common';
import type { ProjectResponse } from '@codebase-ai/contracts';
import { type DatabaseHandle, schema } from '@codebase-ai/server-database';
import {
  DATABASE_SETUP_TIMEOUT_MS,
  describeWithDatabase,
  prepareDedicatedDatabase,
  projectFactory,
  sourceFactory,
} from '@codebase-ai/server-database/testing';
import { testConfig } from '@codebase-ai/server-testing';
import {
  assertNotLeaked,
  createProjectRequestFactory,
  faker,
} from '@codebase-ai/shared-testing';
import { authorizedAgent } from '../../../testing/authorized-agent';
import { createTestApp } from '../../../testing/create-test-app';

describeWithDatabase('projects API', (baseUrl) => {
  let app: INestApplication;
  let handle: DatabaseHandle;

  const api = () => authorizedAgent(app);
  const dbOptions = () => ({ transient: { db: handle.db } });
  const createProject = async (
    body: object = createProjectRequestFactory.build(),
  ): Promise<ProjectResponse> =>
    (await api().post('/projects').send(body).expect(201))
      .body as ProjectResponse;

  beforeAll(async () => {
    const prepared = await prepareDedicatedDatabase(baseUrl, 'projects');
    handle = prepared.handle;
    app = await createTestApp({
      config: testConfig({ DATABASE_URL: prepared.url }),
    });
  }, DATABASE_SETUP_TIMEOUT_MS);

  afterEach(async () => {
    jest.restoreAllMocks();
    await handle.db.delete(schema.projects);
  });

  afterAll(async () => {
    await app?.close();
    await handle?.pool.end();
  });

  describe('create, list, get, update, delete', () => {
    it('creates a private project with a trimmed name', async () => {
      const request = createProjectRequestFactory.build();
      const response = await api()
        .post('/projects')
        .send({ ...request, name: `  ${request.name}  ` })
        .expect(201);
      expect(response.body).toEqual({
        id: expect.stringMatching(/^[0-9a-f-]{36}$/),
        name: request.name,
        description: request.description,
        privacyMode: 'local',
        privacyModeChangedAt: null,
        createdAt: expect.any(String),
        updatedAt: expect.any(String),
      });
    });

    it('creates a project without a description', async () => {
      const { name } = createProjectRequestFactory.build();
      const created = await createProject({ name });
      expect(created.description).toBeNull();
    });

    it('allows two projects with the same name', async () => {
      const { name } = createProjectRequestFactory.build();
      await createProject({ name });
      await createProject({ name });
      const list = await api().get('/projects').expect(200);
      expect(list.body).toHaveLength(2);
    });

    it('lists projects ordered by name', async () => {
      const second = await createProject({ name: 'beta' });
      const first = await createProject({ name: 'alpha' });

      const response = await api().get('/projects').expect(200);

      expect(
        (response.body as ProjectResponse[]).map((project) => project.id),
      ).toEqual([first.id, second.id]);
    });

    it('gets a project by id', async () => {
      const created = await createProject();
      const response = await api().get(`/projects/${created.id}`).expect(200);
      expect(response.body).toEqual(created);
    });

    it('updates the name and description and keeps the privacy mode', async () => {
      const created = await projectFactory.create(
        { privacyMode: 'shareable' },
        dbOptions(),
      );
      const update = createProjectRequestFactory.build();

      const response = await api()
        .patch(`/projects/${created.id}`)
        .send(update)
        .expect(200);

      expect(response.body).toMatchObject({
        id: created.id,
        name: update.name,
        description: update.description,
        privacyMode: 'shareable',
      });
    });

    it('clears the description with null and keeps the name', async () => {
      const created = await createProject();
      const response = await api()
        .patch(`/projects/${created.id}`)
        .send({ description: null })
        .expect(200);
      expect(response.body).toMatchObject({
        name: created.name,
        description: null,
      });
    });

    it('deletes a project with its sources', async () => {
      const created = await createProject();
      await sourceFactory.create({ projectId: created.id }, dbOptions());
      const other = await createProject();
      const kept = await sourceFactory.create(
        { projectId: other.id },
        dbOptions(),
      );

      await api().delete(`/projects/${created.id}`).expect(204);

      await api().get(`/projects/${created.id}`).expect(404);
      const remaining = await handle.db.select().from(schema.sources);
      expect(remaining.map((source) => source.id)).toEqual([kept.id]);
    });

    it('logs changes by id only', async () => {
      const lines: string[] = [];
      jest
        .spyOn(Logger.prototype, 'log')
        .mockImplementation(
          (message: unknown) => void lines.push(String(message)),
        );
      const request = createProjectRequestFactory.build();

      const created = await createProject(request);
      await api().delete(`/projects/${created.id}`).expect(204);

      expect(lines).toContain(`Project created id=${created.id}`);
      expect(lines).toContain(`Project deleted id=${created.id}`);
      assertNotLeaked(lines, request.name, request.description ?? '');
    });

    it('returns 404 for an unknown id', async () => {
      const unknown = faker.string.uuid();
      await api().get(`/projects/${unknown}`).expect(404);
      await api().patch(`/projects/${unknown}`).send({ name: 'x' }).expect(404);
      await api().delete(`/projects/${unknown}`).expect(404);
    });

    it('returns 400 for a malformed id', async () => {
      await api().get('/projects/not-a-uuid').expect(400);
      await api().delete('/projects/not-a-uuid').expect(400);
    });

    it('no longer replaces the sources of a project', async () => {
      const created = await createProject();
      await api()
        .put(`/projects/${created.id}/sources`)
        .send({ sourceIds: [] })
        .expect(404);
    });
  });

  describe('request validation', () => {
    it.each([
      ['missing name', {}],
      ['empty name', { name: '   ' }],
      ['non-string name', { name: faker.number.int() }],
      ['overlong name', { name: faker.string.alpha(101) }],
      ['control characters in name', { name: `${faker.lorem.word()}\u0007` }],
      [
        'overlong description',
        { name: faker.lorem.word(), description: faker.string.alpha(2001) },
      ],
      ['unknown field', { name: faker.lorem.word(), sourceIds: [] }],
      [
        'a privacy mode',
        { name: faker.lorem.word(), privacyMode: 'shareable' },
      ],
    ])('rejects a create with %s', async (_label, body) => {
      await api().post('/projects').send(body).expect(400);
      await api().get('/projects').expect(200).expect([]);
    });

    it.each([
      ['a null name', { name: null }],
      ['an empty name', { name: ' ' }],
      ['an unknown field', { kind: 'other' }],
      ['a privacy mode', { privacyMode: 'shareable' }],
    ])('rejects an update with %s', async (_label, body) => {
      const created = await createProject();
      await api().patch(`/projects/${created.id}`).send(body).expect(400);
      expect((await api().get(`/projects/${created.id}`)).body).toEqual(
        created,
      );
    });
  });
});
