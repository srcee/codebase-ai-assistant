import { faker } from '@codebase-ai/shared-testing';
import { BadRequestException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { projectLinkFactory } from '../../../../testing/factories/job.factory';
import {
  configWithConnections,
  modelConnectionFactory,
  modelFactory,
} from '../../../../testing/factories/model-connection.factory';
import { describeWithFactoryDatabase } from '../../../../testing/factory-test-database';
import { factoryProjects } from '../../../database/schema/factory-projects/table';
import { FactoryProjectNotPublicError } from '../../projects/errors/factory-project-not-public.error';
import type { FactoryProjectsService } from '../../projects/services/factory-projects.service';
import { RoleModelParam } from '../dto/role-model-param.dto';
import { UpdateProjectSettingsDto } from '../dto/update-project-settings.dto';
import { DEFAULT_PROJECT_SETTINGS } from '../types/project-settings';
import { ProjectSettingsService } from './project-settings.service';

describeWithFactoryDatabase(
  'ProjectSettingsService',
  'settings',
  (database) => {
    let isPublic = true;
    let allowedConnections: string[] | undefined;
    let projectId: string;
    const model = modelFactory.build();
    const otherModel = modelFactory.build();
    const usable = modelConnectionFactory.build({ models: [model] });
    const second = modelConnectionFactory.build({ models: [otherModel] });
    const keyless = modelConnectionFactory.build({ available: false });
    const config = configWithConnections([usable, second, keyless]);

    const build = () => {
      const projects = {
        requireLinkedProject: jest.fn(async () => {
          if (!isPublic) throw new FactoryProjectNotPublicError();
          return { host: { allowedConnections } };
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
      allowedConnections = undefined;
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

    it('saves the build loop settings and snapshots them with the rest', async () => {
      const service = build();

      await service.update(
        projectId,
        input({
          maxRounds: 5,
          reviewSecurity: false,
          reviewUx: false,
          reviewUi: true,
          runtimeTimeoutSeconds: 900,
          runtimeMaxTurns: 30,
        }),
      );

      const expected = {
        maxRounds: 5,
        reviewSecurity: false,
        reviewUx: false,
        reviewUi: true,
        builderRuntime: null,
        runtimeTimeoutSeconds: 900,
        runtimeMaxTurns: 30,
      };
      await expect(service.get(projectId)).resolves.toMatchObject(expected);
      await expect(service.effective(projectId)).resolves.toMatchObject(
        expected,
      );
    });

    it('keeps the build loop defaults when the request leaves them out', async () => {
      const saved = await build().update(projectId, input());

      expect(saved).toMatchObject({
        maxRounds: DEFAULT_PROJECT_SETTINGS.maxRounds,
        reviewSecurity: true,
        reviewUx: true,
        reviewUi: true,
        builderRuntime: null,
      });
    });

    it('accepts only a builder runtime that speaks the builder connection protocol', async () => {
      const anthropic = modelConnectionFactory.build({
        protocol: 'anthropic-messages',
        models: [model],
      });
      const mixed = {
        ...config,
        modelConnections: [usable, anthropic],
      };
      const mixedService = new ProjectSettingsService(
        mixed,
        database().service,
        {
          requireLinkedProject: jest.fn(async () => ({
            host: { allowedConnections },
          })),
        } as unknown as FactoryProjectsService,
      );

      await expect(
        mixedService.update(
          projectId,
          input({
            defaultConnectionId: usable.id,
            defaultModel: model.id,
            builderRuntime: 'claude-code',
          }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        mixedService.update(
          projectId,
          input({
            defaultConnectionId: usable.id,
            defaultModel: model.id,
            builderRuntime: 'codex',
          }),
        ),
      ).resolves.toMatchObject({ builderRuntime: 'codex' });
      await expect(
        mixedService.updateRoleModel(
          projectId,
          'builder',
          anthropic.id,
          model.id,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        mixedService.updateRoleModel(projectId, 'builder', usable.id, model.id),
      ).resolves.toEqual([
        { role: 'builder', connectionId: usable.id, model: model.id },
      ]);
    });

    it('does not check the runtime while the builder connection is undecided', async () => {
      await expect(
        build().update(projectId, input({ builderRuntime: 'claude-code' })),
      ).resolves.toMatchObject({ builderRuntime: 'claude-code' });
    });

    it.each([
      [{ maxRounds: 0 }],
      [{ maxRounds: 11 }],
      [{ runtimeTimeoutSeconds: 10 }],
      [{ runtimeMaxTurns: 1000 }],
      [{ builderRuntime: 'gemini' }],
    ])('rejects the invalid build loop settings %j', async (overrides) => {
      const dto = plainToInstance(
        UpdateProjectSettingsDto,
        input(overrides as Partial<UpdateProjectSettingsDto>),
      );

      expect((await validate(dto)).length).toBeGreaterThan(0);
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

    describe('model connections', () => {
      it('lists only usable connections the host allows, without keys or URLs', async () => {
        const service = build();

        const all = await service.connections(projectId);
        allowedConnections = [second.id, keyless.id];
        const allowed = await service.connections(projectId);

        expect(all.map((connection) => connection.id)).toEqual([
          usable.id,
          second.id,
        ]);
        expect(allowed.map((connection) => connection.id)).toEqual([second.id]);
        expect(all[0].models).toEqual(usable.models);
        const text = JSON.stringify(all);
        expect(text).not.toContain(usable.key as string);
        expect(text).not.toContain(usable.baseUrl);
        expect(text).not.toContain('keyEnv');
      });

      it('lets a role override win over the default, and a cleared role fall back', async () => {
        const service = build();
        await service.update(
          projectId,
          input({ defaultConnectionId: usable.id, defaultModel: model.id }),
        );

        await service.updateRoleModel(
          projectId,
          'spec_writer',
          second.id,
          otherModel.id,
        );
        const changed = await service.updateRoleModel(
          projectId,
          'spec_writer',
          usable.id,
          model.id,
        );

        expect(changed).toEqual([
          { role: 'spec_writer', connectionId: usable.id, model: model.id },
        ]);
        expect(await service.clearRoleModel(projectId, 'spec_writer')).toEqual(
          [],
        );
        expect(await service.effective(projectId)).toMatchObject({
          defaultConnectionId: usable.id,
          defaultModel: model.id,
        });
      });

      it.each([
        ['a connection the host does not allow', 'not-allowed'],
        ['a connection without its key', 'keyless'],
        ['an unknown connection', 'unknown'],
        ['a model of another connection', 'wrong-model'],
      ])('refuses %s for a role and for the default', async (_name, kind) => {
        const service = build();
        allowedConnections = [usable.id, keyless.id];
        const connectionId =
          kind === 'not-allowed'
            ? second.id
            : kind === 'keyless'
              ? keyless.id
              : kind === 'unknown'
                ? 'unknown'
                : usable.id;
        const chosenModel = kind === 'wrong-model' ? otherModel.id : model.id;

        await expect(
          service.updateRoleModel(
            projectId,
            'intake',
            connectionId,
            chosenModel,
          ),
        ).rejects.toBeInstanceOf(BadRequestException);
        await expect(
          service.update(
            projectId,
            input({
              defaultConnectionId: connectionId,
              defaultModel: chosenModel,
            }),
          ),
        ).rejects.toBeInstanceOf(BadRequestException);

        expect(await service.roleModels(projectId)).toEqual([]);
        expect((await service.get(projectId)).updatedAt).toBeNull();
      });

      it('needs a default connection and model together, and clears both when omitted', async () => {
        const service = build();

        await expect(
          service.update(projectId, input({ defaultConnectionId: usable.id })),
        ).rejects.toBeInstanceOf(BadRequestException);
        await expect(
          service.update(projectId, input({ defaultModel: model.id })),
        ).rejects.toBeInstanceOf(BadRequestException);

        await service.update(
          projectId,
          input({ defaultConnectionId: usable.id, defaultModel: model.id }),
        );
        const cleared = await service.update(projectId, input());

        expect(cleared).toMatchObject({
          defaultConnectionId: null,
          defaultModel: null,
        });
      });

      it('only accepts a known agent role in the route', async () => {
        const errors = (role: string) =>
          validate(
            plainToInstance(RoleModelParam, {
              projectId: faker.string.uuid(),
              role,
            }),
          );

        expect(await errors('builder')).toEqual([]);
        expect(await errors('admin')).not.toEqual([]);
      });
    });
  },
);
