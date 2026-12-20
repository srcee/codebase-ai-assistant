import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { factoryProjectSettings } from '../../../database/schema/factory-project-settings/table';
import { FactoryDatabaseService } from '../../database/database.service';
import { FactoryProjectsService } from '../../projects/services/factory-projects.service';
import type { UpdateProjectSettingsDto } from '../dto/update-project-settings.dto';
import {
  DEFAULT_PROJECT_SETTINGS,
  type ProjectSettings,
} from '../types/project-settings';
import {
  reservedEnvironmentNames,
  validateCheckEnvironment,
} from '../utils/check-environment';
import { validateProtectedPaths } from '../utils/protected-paths';

export interface ProjectSettingsResponse extends ProjectSettings {
  projectId: string;
  updatedAt: string | null;
}

@Injectable()
export class ProjectSettingsService {
  constructor(
    @Inject(FACTORY_CONFIG) private readonly config: FactoryConfig,
    private readonly database: FactoryDatabaseService,
    private readonly projects: FactoryProjectsService,
  ) {}

  async get(projectId: string): Promise<ProjectSettingsResponse> {
    await this.projects.requireLinkedProject(projectId);
    return this.read(projectId);
  }

  async update(
    projectId: string,
    input: UpdateProjectSettingsDto,
  ): Promise<ProjectSettingsResponse> {
    await this.projects.requireLinkedProject(projectId);
    const problems = [
      ...validateCheckEnvironment(
        input.checkEnvironment,
        reservedEnvironmentNames(this.config),
      ),
      ...validateProtectedPaths(input.protectedPaths),
    ];
    if (problems.length > 0) throw new BadRequestException(problems);
    const values = {
      concurrency: input.concurrency,
      checksCommand: input.checksCommand,
      checkTimeoutSeconds: input.checkTimeoutSeconds,
      checkEnvironment: input.checkEnvironment,
      protectedPaths: input.protectedPaths,
      worktreeRetentionHours: input.worktreeRetentionHours,
    };
    await this.database
      .requireDatabase()
      .insert(factoryProjectSettings)
      .values({ assistantProjectId: projectId, ...values })
      .onConflictDoUpdate({
        target: factoryProjectSettings.assistantProjectId,
        set: { ...values, updatedAt: new Date() },
      });
    return this.read(projectId);
  }

  /** The settings in force for a project, defaults included. No privacy check: callers do their own. */
  async effective(projectId: string): Promise<ProjectSettings> {
    const settings = await this.read(projectId);
    return {
      concurrency: settings.concurrency,
      checksCommand: settings.checksCommand,
      checkTimeoutSeconds: settings.checkTimeoutSeconds,
      checkEnvironment: settings.checkEnvironment,
      protectedPaths: settings.protectedPaths,
      worktreeRetentionHours: settings.worktreeRetentionHours,
    };
  }

  private async read(projectId: string): Promise<ProjectSettingsResponse> {
    const [row] = await this.database
      .requireDatabase()
      .select()
      .from(factoryProjectSettings)
      .where(eq(factoryProjectSettings.assistantProjectId, projectId));
    if (!row) {
      return { projectId, ...DEFAULT_PROJECT_SETTINGS, updatedAt: null };
    }
    return {
      projectId,
      concurrency: row.concurrency,
      checksCommand: row.checksCommand,
      checkTimeoutSeconds: row.checkTimeoutSeconds,
      checkEnvironment: row.checkEnvironment,
      protectedPaths: row.protectedPaths,
      worktreeRetentionHours: row.worktreeRetentionHours,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
