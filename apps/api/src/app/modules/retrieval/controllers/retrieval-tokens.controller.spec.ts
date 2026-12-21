import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import type { RetrievalTokenResponse } from '@codebase-ai/contracts';
import { testConfig } from '@codebase-ai/server-testing';
import { faker } from '@codebase-ai/shared-testing';
import {
  authorizedAgent,
  bearer,
  TEST_FACTORY_TOKEN,
} from '../../../../testing/authorized-agent';
import { createTestApp } from '../../../../testing/create-test-app';
import { DisclosurePolicyService } from '../../privacy/services/disclosure-policy.service';
import { RetrievalTokenService } from '../../auth/services/retrieval-token.service';
import {
  ExternalScopeService,
  NOT_SHAREABLE_MESSAGE,
} from '../services/external-scope.service';

describe('RetrievalTokensController', () => {
  jest.setTimeout(30_000);
  const disclosableProjects = jest.fn();
  const listScopes = jest.fn();
  const resolve = jest.fn();
  let app: INestApplication | undefined;
  const projectId = faker.string.uuid();

  const start = async (enabled = true) => {
    app = await createTestApp({
      config: testConfig(
        enabled ? { EXTERNAL_DISCLOSURE_ENABLED: 'true' } : {},
      ),
      overrides: [
        { provide: DisclosurePolicyService, useValue: { disclosableProjects } },
        { provide: ExternalScopeService, useValue: { listScopes, resolve } },
      ],
    });
    return app.getHttpServer();
  };
  const mint = (
    server: unknown,
    body: object = { projectId, ttlSeconds: 600 },
    token = TEST_FACTORY_TOKEN,
  ) =>
    request(server as never)
      .post('/retrieve/tokens')
      .set('Authorization', bearer(token))
      .send(body);

  beforeEach(() => {
    disclosableProjects
      .mockReset()
      .mockResolvedValue([{ id: projectId, name: 'shared' }]);
    listScopes.mockReset().mockResolvedValue({ projects: [] });
    resolve
      .mockReset()
      .mockResolvedValue({ sourceIds: [], projectOfSource: new Map() });
  });
  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('mints a token for a shared project and reports when it expires', async () => {
    const server = await start();

    const response = await mint(server).expect(201);
    const body = response.body as RetrievalTokenResponse;

    expect(body.token).toMatch(/^caa_rt_[A-Za-z0-9_-]{43}$/);
    expect(Date.parse(body.expiresAt)).toBeGreaterThan(Date.now() + 590_000);
  });

  it('refuses a project that is not shared with the same message as an unknown one', async () => {
    const server = await start();
    disclosableProjects.mockResolvedValue([]);

    const response = await mint(server).expect(403);

    expect(response.body).toMatchObject({ message: NOT_SHAREABLE_MESSAGE });
  });

  it('is only for the factory credential', async () => {
    const server = await start();
    const issued = app
      ?.get(RetrievalTokenService, { strict: false })
      .issue(projectId, 600);

    await authorizedAgent(app as INestApplication)
      .post('/retrieve/tokens')
      .send({ projectId, ttlSeconds: 600 })
      .expect(403);
    await mint(server, undefined, issued?.token).expect(403);
    await request(server)
      .post('/retrieve/tokens')
      .send({ projectId, ttlSeconds: 600 })
      .expect(401);
    expect(disclosableProjects).not.toHaveBeenCalled();
  });

  it('answers 404 while external disclosure is off', async () => {
    const server = await start(false);

    await mint(server).expect(404);
  });

  it.each([
    [{ projectId: 'not-a-uuid', ttlSeconds: 600 }],
    [{ projectId, ttlSeconds: 59 }],
    [{ projectId, ttlSeconds: 14401 }],
    [{ projectId, ttlSeconds: 'soon' }],
    [{ ttlSeconds: 600 }],
  ])('rejects the invalid request %j', async (body) => {
    const server = await start();

    await mint(server, body).expect(400);
    expect(disclosableProjects).not.toHaveBeenCalled();
  });

  it('lets the minted token read its project and nothing else, until it is revoked', async () => {
    const server = await start();
    const { id, token } = (await mint(server).expect(201))
      .body as RetrievalTokenResponse;

    await request(server)
      .get('/retrieve/scopes')
      .set('Authorization', bearer(token))
      .expect(200);
    expect(listScopes).toHaveBeenCalledWith(projectId);
    await request(server)
      .get('/projects')
      .set('Authorization', bearer(token))
      .expect(403);
    await request(server)
      .delete(`/retrieve/tokens/${id}`)
      .set('Authorization', bearer(token))
      .expect(403);

    await request(server)
      .delete(`/retrieve/tokens/${id}`)
      .set('Authorization', bearer(TEST_FACTORY_TOKEN))
      .expect(204);
    await request(server)
      .get('/retrieve/scopes')
      .set('Authorization', bearer(token))
      .expect(401);
  });

  it('answers 204 when revoking an unknown token and 400 for a malformed id', async () => {
    const server = await start();

    await request(server)
      .delete(`/retrieve/tokens/${faker.string.uuid()}`)
      .set('Authorization', bearer(TEST_FACTORY_TOKEN))
      .expect(204);
    await request(server)
      .delete('/retrieve/tokens/not-a-uuid')
      .set('Authorization', bearer(TEST_FACTORY_TOKEN))
      .expect(400);
  });

  it('passes the token project to a search so it cannot reach another project', async () => {
    const server = await start();
    const { token } = (await mint(server).expect(201))
      .body as RetrievalTokenResponse;

    await request(server)
      .post('/retrieve')
      .set('Authorization', bearer(token))
      .send({ query: 'anything' })
      .expect(200);

    expect(resolve).toHaveBeenCalledWith({ query: 'anything' }, projectId);
  });
});
