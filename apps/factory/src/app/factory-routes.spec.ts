import { type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { faker } from '@codebase-ai/shared-testing';
import { FACTORY_CONFIG, loadFactoryConfig } from './config/factory-config';
import { configureFactoryApp } from './configure-factory-app';
import { GateController } from './modules/gate/controllers/gate.controller';
import { JobGateService } from './modules/gate/services/job-gate.service';
import { VerifyService } from './modules/gate/services/verify.service';
import { JobsController } from './modules/jobs/controllers/jobs.controller';
import { JobsService } from './modules/jobs/services/jobs.service';
import { ProjectSettingsController } from './modules/settings/controllers/project-settings.controller';
import { ProjectSettingsService } from './modules/settings/services/project-settings.service';

describe('factory job, settings, and gate routes', () => {
  const projectId = faker.string.uuid();
  const jobId = faker.string.uuid();
  let app: INestApplication;
  const jobs = {
    create: jest.fn(async () => ({ id: jobId })),
    list: jest.fn(async () => []),
    get: jest.fn(async () => ({ job: { id: jobId } })),
    pause: jest.fn(async () => ({ id: jobId })),
    resume: jest.fn(async () => ({ id: jobId })),
    reject: jest.fn(async () => ({ id: jobId })),
  };
  const settings = {
    get: jest.fn(async () => ({})),
    update: jest.fn(async () => ({})),
  };
  const verify = { verify: jest.fn(async () => ({ result: 'pass' })) };
  const jobGate = { request: jest.fn(async () => ({ id: jobId })) };

  const start = async (disclosure: boolean) => {
    const moduleRef = await Test.createTestingModule({
      controllers: [JobsController, ProjectSettingsController, GateController],
      providers: [
        {
          provide: FACTORY_CONFIG,
          useValue: loadFactoryConfig({
            EXTERNAL_DISCLOSURE_ENABLED: String(disclosure),
          }),
        },
        { provide: JobsService, useValue: jobs },
        { provide: ProjectSettingsService, useValue: settings },
        { provide: VerifyService, useValue: verify },
        { provide: JobGateService, useValue: jobGate },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    configureFactoryApp(app);
    await app.init();
  };

  afterEach(async () => {
    jest.clearAllMocks();
    await app?.close();
  });

  const validSettings = {
    concurrency: 2,
    checksCommand: 'npm test',
    checkTimeoutSeconds: 600,
    checkEnvironment: { NX_DAEMON: 'false' },
    protectedPaths: ['.github/**'],
    worktreeRetentionHours: 24,
  };

  describe('with sharing enabled', () => {
    beforeEach(() => start(true));

    it('creates a job from an issue number', async () => {
      await request(app.getHttpServer())
        .post(`/factory/projects/${projectId}/jobs`)
        .send({ issueNumber: 12 })
        .expect(201);

      expect(jobs.create).toHaveBeenCalledWith(projectId, 12);
    });

    it.each([
      {},
      { issueNumber: 0 },
      { issueNumber: 'x' },
      { issueNumber: 1, extra: 1 },
    ])('refuses the job body %j', async (body) => {
      await request(app.getHttpServer())
        .post(`/factory/projects/${projectId}/jobs`)
        .send(body)
        .expect(400);

      expect(jobs.create).not.toHaveBeenCalled();
    });

    it('refuses ids that are not UUIDs', async () => {
      await request(app.getHttpServer())
        .get('/factory/jobs/not-a-uuid')
        .expect(400);
      await request(app.getHttpServer())
        .get('/factory/projects/not-a-uuid/jobs')
        .expect(400);
      await request(app.getHttpServer())
        .post('/factory/projects/nope/verify')
        .expect(400);
    });

    it('routes the job actions', async () => {
      const server = app.getHttpServer();
      await request(server)
        .get(`/factory/projects/${projectId}/jobs`)
        .expect(200);
      await request(server).get(`/factory/jobs/${jobId}`).expect(200);
      await request(server).post(`/factory/jobs/${jobId}/pause`).expect(200);
      await request(server).post(`/factory/jobs/${jobId}/resume`).expect(200);
      await request(server)
        .post(`/factory/jobs/${jobId}/reject`)
        .send({ reason: 'not now' })
        .expect(200);
      await request(server).post(`/factory/jobs/${jobId}/gate`).expect(202);
      await request(server)
        .post(`/factory/projects/${projectId}/verify`)
        .expect(200);

      expect(jobs.reject).toHaveBeenCalledWith(jobId, 'not now');
      expect(jobGate.request).toHaveBeenCalledWith(jobId);
      expect(verify.verify).toHaveBeenCalledWith(projectId);
    });

    it.each([
      {},
      { reason: '' },
      { reason: '   ' },
      { reason: 'x'.repeat(501) },
    ])('refuses the reject body %j', async (body) => {
      await request(app.getHttpServer())
        .post(`/factory/jobs/${jobId}/reject`)
        .send(body)
        .expect(400);

      expect(jobs.reject).not.toHaveBeenCalled();
    });

    it('reads and replaces project settings', async () => {
      const server = app.getHttpServer();
      await request(server)
        .get(`/factory/projects/${projectId}/settings`)
        .expect(200);
      await request(server)
        .put(`/factory/projects/${projectId}/settings`)
        .send(validSettings)
        .expect(200);

      expect(settings.update).toHaveBeenCalledWith(projectId, validSettings);
    });

    it.each([
      { concurrency: 0 },
      { concurrency: 17 },
      { checkTimeoutSeconds: 5 },
      { worktreeRetentionHours: -1 },
      { checksCommand: 5 },
      { protectedPaths: 'x' },
      { checkEnvironment: 'x' },
      { unknown: true },
    ])('refuses settings with %j', async (override) => {
      await request(app.getHttpServer())
        .put(`/factory/projects/${projectId}/settings`)
        .send({ ...validSettings, ...override })
        .expect(400);

      expect(settings.update).not.toHaveBeenCalled();
    });
  });

  describe('with sharing disabled', () => {
    beforeEach(() => start(false));

    it('reports the factory unavailable on every route and calls nothing', async () => {
      const server = app.getHttpServer();
      const responses = [
        await request(server)
          .post(`/factory/projects/${projectId}/jobs`)
          .send({ issueNumber: 1 }),
        await request(server).get(`/factory/projects/${projectId}/jobs`),
        await request(server).get(`/factory/jobs/${jobId}`),
        await request(server).post(`/factory/jobs/${jobId}/pause`),
        await request(server).post(`/factory/jobs/${jobId}/gate`),
        await request(server).post(`/factory/projects/${projectId}/verify`),
        await request(server).get(`/factory/projects/${projectId}/settings`),
      ];

      expect(responses.map((response) => response.status)).toEqual(
        responses.map(() => 503),
      );
      for (const mock of [
        jobs.create,
        jobs.list,
        jobs.get,
        jobs.pause,
        jobGate.request,
        verify.verify,
        settings.get,
      ]) {
        expect(mock).not.toHaveBeenCalled();
      }
    });
  });
});
