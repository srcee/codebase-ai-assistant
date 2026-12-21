import { Controller, Get, type INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Credentials } from '../decorators/credentials.decorator';
import { CurrentCredential } from '../decorators/current-credential.decorator';
import { Public } from '../decorators/public.decorator';
import { RetrievalTokenService } from '../modules/auth/services/retrieval-token.service';
import type { RequestCredential } from '../modules/auth/types/request-credential';
import {
  bearer,
  TEST_API_TOKEN,
  TEST_FACTORY_TOKEN,
} from '../../testing/authorized-agent';
import { createTestApp } from '../../testing/create-test-app';

@Controller('probe')
class ProbeController {
  @Get('default')
  byDefault(@CurrentCredential() credential: RequestCredential) {
    return credential;
  }

  @Get('retrieval')
  @Credentials('main', 'factory', 'retrieval')
  forRetrieval(@CurrentCredential() credential: RequestCredential) {
    return credential;
  }

  @Get('factory-only')
  @Credentials('factory')
  forFactory() {
    return { ok: true };
  }

  @Get('public')
  @Public()
  open() {
    return { ok: true };
  }
}

describe('ApiTokenGuard', () => {
  jest.setTimeout(30_000);
  let app: INestApplication;
  let server: ReturnType<INestApplication['getHttpServer']>;
  let issue: (projectId: string) => { id: string; token: string };

  beforeAll(async () => {
    app = await createTestApp({ controllers: [ProbeController] });
    server = app.getHttpServer();
    const tokens = app.get(RetrievalTokenService, { strict: false });
    issue = (projectId) => tokens.issue(projectId, 600);
  });
  afterAll(() => app.close());

  const get = (path: string, token?: string) => {
    const call = request(server).get(`/probe/${path}`);
    return token === undefined
      ? call
      : call.set('Authorization', bearer(token));
  };

  it('lets the main token call a route that names no credentials', async () => {
    const response = await get('default', TEST_API_TOKEN).expect(200);

    expect(response.body).toEqual({ kind: 'main' });
  });

  it('refuses the factory credential and retrieval tokens on a route that names no credentials', async () => {
    const issued = issue('a-project');

    await get('default', TEST_FACTORY_TOKEN).expect(403);
    await get('default', issued.token).expect(403);
  });

  it('identifies each credential kind on a route that accepts them', async () => {
    const issued = issue('project-1');

    expect((await get('retrieval', TEST_API_TOKEN).expect(200)).body).toEqual({
      kind: 'main',
    });
    expect(
      (await get('retrieval', TEST_FACTORY_TOKEN).expect(200)).body,
    ).toEqual({
      kind: 'factory',
    });
    expect((await get('retrieval', issued.token).expect(200)).body).toEqual({
      kind: 'retrieval',
      projectId: 'project-1',
      tokenId: issued.id,
    });
  });

  it('accepts only the factory credential where only it is named', async () => {
    const issued = issue('project-1');

    await get('factory-only', TEST_FACTORY_TOKEN).expect(200);
    await get('factory-only', TEST_API_TOKEN).expect(403);
    await get('factory-only', issued.token).expect(403);
  });

  it('answers 401 to missing, malformed, unknown, and expired tokens', async () => {
    const tokens = app.get(RetrievalTokenService, { strict: false });
    const expired = tokens.issue(
      'project-1',
      60,
      new Date(Date.now() - 120_000),
    );

    await get('retrieval').expect(401);
    await get('retrieval', 'not-a-token').expect(401);
    await get('retrieval', expired.token).expect(401);
    await request(server)
      .get('/probe/retrieval')
      .set('Authorization', 'Basic abc')
      .expect(401);
  });

  it('stops accepting a revoked retrieval token', async () => {
    const issued = issue('project-1');
    await get('retrieval', issued.token).expect(200);

    app.get(RetrievalTokenService, { strict: false }).revoke(issued.id);

    await get('retrieval', issued.token).expect(401);
  });

  it('keeps public routes open', async () => {
    await get('public').expect(200);
  });
});
