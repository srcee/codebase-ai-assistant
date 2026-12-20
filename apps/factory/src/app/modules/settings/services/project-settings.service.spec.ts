import { faker } from '@codebase-ai/shared-testing';
import { BadRequestException } from '@nestjs/common';
import { loadFactoryConfig } from '../../../config/factory-config';
import { projectLinkFactory } from '../../../../testing/factories/job.factory';
import { describeWithFactoryDatabase } from '../../../../testing/factory-test-database';
import { factoryProjects } from '../../../database/schema/factory-projects/table';
import { FactoryProjectNotPublicError } from '../../projects/errors/factory-project-not-public.error';
import type { FactoryProjectsService } from '../../projects/services/factory-projects.service';
import type { UpdateProjectSettingsDto } from '../dto/update-project-settings.dto';
import { DEFAULT_PROJECT_SETTINGS } from '../types/project-settings';
import { ProjectSettingsService } from './project-settings.service';

describeWithFactoryDatabase(
  'ProjectSettingsService',
  'settings',
  (database) => {
    let isPublic = true;
    let projectId: string;
    const config = loadFactoryConfig({ EXTERNAL_DISCLOSURE_ENABLED: 'true' });

    const build = () => {
      const projects = {
        requireLinkedProject: jest.fn(async () => {
          if (!isPublic) throw new FactoryProjectNotPublicError();
        }),
      };
      return new ProjectSettingsService(
        config,
        database().service,
        projects as unknown as FactoryProjectsService,
      );
    };

    const input = (
      overrides: Partial<UpdateProjectSettingsDto> = {},
    ): UpdateProjectSettingsDto => ({
      concurrency: 2,
      checksCommand: 'npm run check',
      checkTimeoutSeconds: 600,
      checkEnvironment: {
        NX_DAEMON: 'false',
        PORT: '4300+${FACTORY_JOB_SLOT}',
      },
      protectedPaths: ['.github/**'],
      worktreeRetentionHours: 12,
      ...overrides,
    });

    beforeEach(async () => {
      isPublic = true;
      const [link] = await database()
        .db.insert(factoryProjects)
        .values(projectLinkFactory.build())
        .returning();
      projectId = link.assistantProjectId;
    });

    it('returns the defaults until settings are saved', async () => {
      const settings = await build().get(projectId);

      expect(settings).toEqual({
        projectId,
        ...DEFAULT_PROJECT_SETTINGS,
        updatedAt: null,
      });
      expect(settings.concurrency).toBe(1);
    });

    it('saves and returns the full settings, replacing the earlier ones', async () => {
      const service = build();
      await service.update(projectId, input());

      const second = await service.update(
        projectId,
        input({ concurrency: 3, protectedPaths: [], checkEnvironment: {} }),
      );

      expect(second).toMatchObject({
        projectId,
        concurrency: 3,
        checksCommand: 'npm run check',
        checkTimeoutSeconds: 600,
        checkEnvironment: {},
        protectedPaths: [],
        worktreeRetentionHours: 12,
      });
      expect(second.updatedAt).not.toBeNull();
      await expect(service.effective(projectId)).resolves.toMatchObject({
        concurrency: 3,
      });
    });

    it.each([
      [
        'a reserved factory variable',
        { checkEnvironment: { FACTORY_DATABASE_URL: 'x' } },
      ],
      [
        'a host token variable',
        { checkEnvironment: { GITHUB_COM_TOKEN: 'x' } },
      ],
      ['an absolute protected path', { protectedPaths: ['/etc'] }],
      [
        'a protected path that leaves the repository',
        { protectedPaths: ['../x'] },
      ],
    ])('refuses %s and saves nothing', async (_name, overrides) => {
      const service = build();

      await expect(
        service.update(projectId, input(overrides)),
      ).rejects.toBeInstanceOf(BadRequestException);

      expect((await service.get(projectId)).updatedAt).toBeNull();
    });

    it('reads and writes nothing for a project that is not public or not linked', async () => {
      const service = build();
      isPublic = false;

      await expect(service.get(projectId)).rejects.toBeInstanceOf(
        FactoryProjectNotPublicError,
      );
      await expect(service.update(projectId, input())).rejects.toBeInstanceOf(
        FactoryProjectNotPublicError,
      );
      isPublic = true;
      expect((await service.get(projectId)).updatedAt).toBeNull();
    });

    it('gives the scheduler defaults for a project without settings, without a privacy check', async () => {
      const service = build();
      isPublic = false;

      await expect(service.effective(faker.string.uuid())).resolves.toEqual(
        DEFAULT_PROJECT_SETTINGS,
      );
    });
  },
);
