import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { testConfig } from '@codebase-ai/server-testing';
import { assertNotLeaked, CANARY_SECRET } from '@codebase-ai/shared-testing';
import { authorizedAgent } from '../../../../testing/authorized-agent';
import { createTestApp } from '../../../../testing/create-test-app';

describe('SettingsController', () => {
  const open = (env: Record<string, string> = {}) =>
    createTestApp({ config: testConfig(env) });

  let app: INestApplication | undefined;

  afterEach(async () => {
    await app?.close();
    app = undefined;
  });

  it('reports sharing as disabled by default', async () => {
    app = await open();

    const response = await authorizedAgent(app).get('/settings').expect(200);

    expect(response.body.externalDisclosureEnabled).toBe(false);
  });

  it('reports sharing as enabled when the switch is on', async () => {
    app = await open({ EXTERNAL_DISCLOSURE_ENABLED: 'true' });

    const response = await authorizedAgent(app).get('/settings').expect(200);

    expect(response.body.externalDisclosureEnabled).toBe(true);
  });

  it('reports the upload limits from the configuration', async () => {
    app = await open({
      UPLOAD_MAX_FILES: '25',
      DOCUMENT_MAX_BYTES: '2048',
      INGEST_MAX_FILE_BYTES: '4096',
    });

    const response = await authorizedAgent(app).get('/settings').expect(200);

    expect(response.body.uploadLimits).toEqual({
      maxFilesPerBatch: 25,
      maxDocumentBytes: 2048,
      maxCodeFileBytes: 4096,
    });
  });

  it('requires the API token', async () => {
    app = await open();

    await request(app.getHttpServer()).get('/settings').expect(401);
  });

  it('exposes only the switch and the upload limits, never paths or secrets', async () => {
    app = await open({
      EXTERNAL_DISCLOSURE_ENABLED: 'true',
      DATABASE_URL: `postgres://user:${CANARY_SECRET}@localhost/db`,
    });

    const response = await authorizedAgent(app).get('/settings').expect(200);

    expect(Object.keys(response.body)).toEqual([
      'externalDisclosureEnabled',
      'uploadLimits',
    ]);
    assertNotLeaked([response.body, response.headers], CANARY_SECRET);
  });
});
