import { faker } from '@codebase-ai/shared-testing';
import { loadFactoryConfig } from '../../../config/factory-config';
import { makeTempDir, removeDir } from '../../../../testing/git-fixtures';
import { FactoryProjectNotPublicError } from '../../projects/errors/factory-project-not-public.error';
import type { FactoryProjectsService } from '../../projects/services/factory-projects.service';
import type { ProjectSettingsService } from '../../settings/services/project-settings.service';
import { DEFAULT_PROJECT_SETTINGS } from '../../settings/types/project-settings';
import { HostRunnerAdapter } from '../../runner/adapters/host/host-runner.adapter';
import type { WorktreeService } from '../../workspace/services/worktree.service';
import { GateSlotService } from './gate-slot.service';
import { GateService } from './gate.service';
import { VerifyService } from './verify.service';

const node = (script: string) => `node -e "${script}"`;

describe('VerifyService', () => {
  let directory: string;
  const token = faker.string.alphanumeric(40);
  const projectId = faker.string.uuid();
  let checksCommand: string;
  let isPublic: boolean;

  beforeEach(() => {
    directory = makeTempDir();
    checksCommand = node("console.log('verified')");
    isPublic = true;
  });
  afterEach(() => removeDir(directory));

  const build = () => {
    const config = loadFactoryConfig({
      EXTERNAL_DISCLOSURE_ENABLED: 'true',
      GITHUB_COM_TOKEN: token,
    });
    const projects = {
      requireLinkedProject: jest.fn(async () => {
        if (!isPublic) throw new FactoryProjectNotPublicError();
        return {
          link: { owner: 'acme', repo: 'app', baseBranch: 'develop' },
          host: config.githubHosts[0],
        };
      }),
    };
    const settings = {
      effective: jest.fn(async () => ({
        ...DEFAULT_PROJECT_SETTINGS,
        checksCommand,
        checkTimeoutSeconds: 30,
      })),
    };
    const worktrees = {
      prepareVerifyWorktree: jest.fn(async () => directory),
      removeWorktree: jest.fn(async () => undefined),
    };
    const slots = new GateSlotService(config);
    const service = new VerifyService(
      config,
      projects as unknown as FactoryProjectsService,
      settings as unknown as ProjectSettingsService,
      worktrees as unknown as WorktreeService,
      slots,
      new GateService(config, new HostRunnerAdapter()),
    );
    return { service, worktrees, slots };
  };

  it('runs the checks on a fresh checkout of the base branch and removes it afterwards', async () => {
    const { service, worktrees, slots } = build();

    const result = await service.verify(projectId);

    expect(result).toMatchObject({
      result: 'pass',
      exitCode: 0,
      baseBranch: 'develop',
    });
    expect(result.output).toContain('verified');
    expect(worktrees.prepareVerifyWorktree).toHaveBeenCalledWith(
      expect.objectContaining({
        projectId,
        baseBranch: 'develop',
        remoteUrl: 'https://github.com/acme/app.git',
        token,
      }),
    );
    expect(worktrees.removeWorktree).toHaveBeenCalledWith(projectId, directory);
    expect(slots.inUse()).toBe(0);
  });

  it('reports a failing command as a failed verification', async () => {
    checksCommand = node('process.exit(1)');
    const { service } = build();

    await expect(service.verify(projectId)).resolves.toMatchObject({
      result: 'fail',
      exitCode: 1,
    });
  });

  it('refuses when no checks command is configured, before touching git', async () => {
    checksCommand = '';
    const { service, worktrees } = build();

    await expect(service.verify(projectId)).rejects.toMatchObject({
      status: 422,
    });
    expect(worktrees.prepareVerifyWorktree).not.toHaveBeenCalled();
  });

  it('answers 409 without a checkout when every gate slot is busy', async () => {
    const { service, worktrees, slots } = build();
    slots.tryAcquire();

    await expect(service.verify(projectId)).rejects.toMatchObject({
      status: 409,
    });
    expect(worktrees.prepareVerifyWorktree).not.toHaveBeenCalled();
    expect(slots.inUse()).toBe(1);
  });

  it('answers 502 with a fixed message and frees the slot when the checkout fails', async () => {
    const { service, worktrees, slots } = build();
    worktrees.prepareVerifyWorktree.mockRejectedValue(
      new Error(`clone of https://x:${token}@example.test failed`),
    );

    const failure = await service
      .verify(projectId)
      .catch((error: Error) => error);

    expect(failure).toMatchObject({ status: 502 });
    expect((failure as Error).message).not.toContain(token);
    expect(slots.inUse()).toBe(0);
  });

  it('checks the project is public first', async () => {
    isPublic = false;
    const { service, worktrees } = build();

    await expect(service.verify(projectId)).rejects.toBeInstanceOf(
      FactoryProjectNotPublicError,
    );
    expect(worktrees.prepareVerifyWorktree).not.toHaveBeenCalled();
  });
});
