import { BadRequestException, Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { factoryProjectSettings } from '../../../database/schema/factory-project-settings/table';
import { factoryRoleModels } from '../../../database/schema/factory-role-models/table';
import type {
  AgentRole,
  AgentRuntimeId,
} from '../../../database/schema/shared/values';
import { RUNTIME_PROTOCOL } from '../../agents/constants/agent-runtimes';
import { FactoryDatabaseService } from '../../database/database.service';
import {
  FactoryProjectsService,
  type LinkedFactoryProject,
} from '../../projects/services/factory-projects.service';
import type { UpdateProjectSettingsDto } from '../dto/update-project-settings.dto';
import type {
  ModelConnectionResponse,
  RoleModelResponse,
} from '../types/model-connection-response';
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

  /** Only connections this machine can use and the project's GitHub host allows; never keys or URLs. */
  async connections(projectId: string): Promise<ModelConnectionResponse[]> {
    const { host } = await this.projects.requireLinkedProject(projectId);
    return this.config.modelConnections
      .filter(
        (connection) =>
          connection.available &&
          (!host.allowedConnections ||
            host.allowedConnections.includes(connection.id)),
      )
      .map((connection) => ({
        id: connection.id,
        label: connection.label,
        protocol: connection.protocol,
        models: connection.models,
      }));
  }

  async roleModels(projectId: string): Promise<RoleModelResponse[]> {
    await this.projects.requireLinkedProject(projectId);
    const rows = await this.database
      .requireDatabase()
      .select()
      .from(factoryRoleModels)
      .where(eq(factoryRoleModels.projectId, projectId));
    return rows.map(({ role, connectionId, model }) => ({
      role,
      connectionId,
      model,
    }));
  }

  async updateRoleModel(
    projectId: string,
    role: AgentRole,
    connectionId: string,
    model: string,
  ): Promise<RoleModelResponse[]> {
    const linked = await this.projects.requireLinkedProject(projectId);
    this.assertModelChoice(linked, 'connectionId', connectionId, model);
    if (role === 'builder') {
      const { builderRuntime } = await this.read(projectId);
      if (builderRuntime) this.assertRuntimeFits(builderRuntime, connectionId);
    }
    await this.database
      .requireDatabase()
      .insert(factoryRoleModels)
      .values({ projectId, role, connectionId, model })
      .onConflictDoUpdate({
        target: [factoryRoleModels.projectId, factoryRoleModels.role],
        set: { connectionId, model, updatedAt: new Date() },
      });
    return this.roleModels(projectId);
  }

  /** The role goes back to the project default. */
  async clearRoleModel(
    projectId: string,
    role: AgentRole,
  ): Promise<RoleModelResponse[]> {
    await this.projects.requireLinkedProject(projectId);
    await this.database
      .requireDatabase()
      .delete(factoryRoleModels)
      .where(
        and(
          eq(factoryRoleModels.projectId, projectId),
          eq(factoryRoleModels.role, role),
        ),
      );
    return this.roleModels(projectId);
  }

  async get(projectId: string): Promise<ProjectSettingsResponse> {
    await this.projects.requireLinkedProject(projectId);
    return this.read(projectId);
  }

  async update(
    projectId: string,
    input: UpdateProjectSettingsDto,
  ): Promise<ProjectSettingsResponse> {
    const linked = await this.projects.requireLinkedProject(projectId);
    const problems = [
      ...validateCheckEnvironment(
        input.checkEnvironment,
        reservedEnvironmentNames(this.config),
      ),
      ...validateProtectedPaths(input.protectedPaths),
    ];
    if (problems.length > 0) throw new BadRequestException(problems);
    if (input.defaultConnectionId || input.defaultModel) {
      if (!input.defaultConnectionId || !input.defaultModel) {
        throw new BadRequestException([
          'defaultConnectionId and defaultModel go together',
        ]);
      }
      this.assertModelChoice(
        linked,
        'defaultConnectionId',
        input.defaultConnectionId,
        input.defaultModel,
      );
    }
    const values = {
      concurrency: input.concurrency,
      checksCommand: input.checksCommand,
      checkTimeoutSeconds: input.checkTimeoutSeconds,
      checkEnvironment: input.checkEnvironment,
      protectedPaths: input.protectedPaths,
      worktreeRetentionHours: input.worktreeRetentionHours,
      defaultConnectionId: input.defaultConnectionId ?? null,
      defaultModel: input.defaultModel ?? null,
      budgetUsd: input.budgetUsd?.toString() ?? null,
      autoStart: input.autoStart ?? false,
      maxRounds: input.maxRounds ?? DEFAULT_PROJECT_SETTINGS.maxRounds,
      reviewSecurity:
        input.reviewSecurity ?? DEFAULT_PROJECT_SETTINGS.reviewSecurity,
      reviewUx: input.reviewUx ?? DEFAULT_PROJECT_SETTINGS.reviewUx,
      reviewUi: input.reviewUi ?? DEFAULT_PROJECT_SETTINGS.reviewUi,
      builderRuntime: input.builderRuntime ?? null,
      runtimeTimeoutSeconds:
        input.runtimeTimeoutSeconds ??
        DEFAULT_PROJECT_SETTINGS.runtimeTimeoutSeconds,
      runtimeMaxTurns:
        input.runtimeMaxTurns ?? DEFAULT_PROJECT_SETTINGS.runtimeMaxTurns,
    };
    if (values.builderRuntime) {
      const builder = await this.builderConnectionId(
        projectId,
        values.defaultConnectionId,
      );
      this.assertRuntimeFits(values.builderRuntime, builder);
    }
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
      defaultConnectionId: settings.defaultConnectionId,
      defaultModel: settings.defaultModel,
      budgetUsd: settings.budgetUsd,
      autoStart: settings.autoStart,
      maxRounds: settings.maxRounds,
      reviewSecurity: settings.reviewSecurity,
      reviewUx: settings.reviewUx,
      reviewUi: settings.reviewUi,
      builderRuntime: settings.builderRuntime,
      runtimeTimeoutSeconds: settings.runtimeTimeoutSeconds,
      runtimeMaxTurns: settings.runtimeMaxTurns,
    };
  }

  /** The connection the builder will use: its own override, else the project default. */
  private async builderConnectionId(
    projectId: string,
    defaultConnectionId: string | null,
  ): Promise<string | null> {
    const [row] = await this.database
      .requireDatabase()
      .select()
      .from(factoryRoleModels)
      .where(
        and(
          eq(factoryRoleModels.projectId, projectId),
          eq(factoryRoleModels.role, 'builder'),
        ),
      );
    return row?.connectionId ?? defaultConnectionId;
  }

  /** A runtime that cannot speak the builder connection's protocol is refused; an undecided connection is not checked yet. */
  private assertRuntimeFits(
    runtime: AgentRuntimeId,
    connectionId: string | null,
  ): void {
    if (!connectionId) return;
    const connection = this.config.modelConnections.find(
      (candidate) => candidate.id === connectionId,
    );
    if (connection && RUNTIME_PROTOCOL[runtime] !== connection.protocol) {
      throw new BadRequestException([
        `builderRuntime: ${runtime} cannot use the ${connection.protocol} protocol of the builder connection`,
      ]);
    }
  }

  private assertModelChoice(
    { host }: LinkedFactoryProject,
    field: string,
    connectionId: string,
    model: string,
  ): void {
    const connection = this.config.modelConnections.find(
      (candidate) => candidate.id === connectionId,
    );
    if (!connection?.available) {
      throw new BadRequestException([
        `${field}: connection unavailable on this machine`,
      ]);
    }
    if (
      host.allowedConnections &&
      !host.allowedConnections.includes(connectionId)
    ) {
      throw new BadRequestException([
        `${field}: connection not allowed for this GitHub host`,
      ]);
    }
    if (!connection.models.some((candidate) => candidate.id === model)) {
      throw new BadRequestException([
        `${field}: model not provided by the connection`,
      ]);
    }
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
      defaultConnectionId: row.defaultConnectionId,
      defaultModel: row.defaultModel,
      budgetUsd: row.budgetUsd ? Number(row.budgetUsd) : null,
      autoStart: row.autoStart,
      maxRounds: row.maxRounds,
      reviewSecurity: row.reviewSecurity,
      reviewUx: row.reviewUx,
      reviewUi: row.reviewUi,
      builderRuntime: row.builderRuntime,
      runtimeTimeoutSeconds: row.runtimeTimeoutSeconds,
      runtimeMaxTurns: row.runtimeMaxTurns,
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
