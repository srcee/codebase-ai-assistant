import { randomUUID } from 'node:crypto';
import {
  BadGatewayException,
  Inject,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { FactoryProjectsService } from '../../projects/services/factory-projects.service';
import { ProjectSettingsService } from '../../settings/services/project-settings.service';
import { WorktreeService } from '../../workspace/services/worktree.service';
import { remoteUrlFor } from '../../workspace/utils/remote-url';
import { GateNotConfiguredError } from '../errors/gate-not-configured.error';
import { GateSlotsBusyError } from '../errors/gate-slots-busy.error';
import type { GateOutcome } from '../types/gate-outcome';
import { GateSlotService } from './gate-slot.service';
import { GateService } from './gate.service';

export interface VerifyResponse extends GateOutcome {
  baseBranch: string;
}

/** Runs the checks command on a clean copy of the base branch to prove it works. */
@Injectable()
export class VerifyService {
  private readonly logger = new Logger(VerifyService.name);

  constructor(
    @Inject(FACTORY_CONFIG) private readonly config: FactoryConfig,
    private readonly projects: FactoryProjectsService,
    private readonly settings: ProjectSettingsService,
    private readonly worktrees: WorktreeService,
    private readonly slots: GateSlotService,
    private readonly gate: GateService,
  ) {}

  async verify(projectId: string): Promise<VerifyResponse> {
    const { link, host } = await this.projects.requireLinkedProject(projectId);
    const settings = await this.settings.effective(projectId);
    if (settings.checksCommand.trim().length === 0) {
      throw new GateNotConfiguredError();
    }
    const slot = this.slots.tryAcquire();
    if (slot === null) throw new GateSlotsBusyError();
    let path: string | undefined;
    try {
      try {
        path = await this.worktrees.prepareVerifyWorktree({
          projectId,
          remoteUrl: remoteUrlFor(host, link.owner, link.repo),
          token: host.token ?? '',
          baseBranch: link.baseBranch,
          name: `verify-${randomUUID().slice(0, 8)}`,
        });
      } catch (error) {
        this.logger.warn(
          `Verify checkout failed project=${projectId} reason=${error instanceof Error ? error.name : 'error'}`,
        );
        throw new BadGatewayException(
          'The base branch could not be checked out',
        );
      }
      const outcome = await this.gate.run({
        worktreePath: path,
        command: settings.checksCommand,
        timeoutSeconds: settings.checkTimeoutSeconds,
        declaredEnvironment: settings.checkEnvironment,
        slot,
      });
      return { ...outcome, baseBranch: link.baseBranch };
    } finally {
      this.slots.release(slot);
      if (path) {
        await this.worktrees
          .removeWorktree(projectId, path)
          .catch(() => undefined);
      }
    }
  }
}
