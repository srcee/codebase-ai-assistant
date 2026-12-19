import {
  BadRequestException,
  Inject,
  Injectable,
  Logger,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
  type FactoryGitHubHost,
} from '../../../config/factory-config';
import { factoryProjects } from '../../../database/schema/factory-projects/table';
import { FactoryDatabaseService } from '../../database/database.service';
import { FactoryEgressError } from '../../egress/errors/factory-egress.error';
import { GitHubClient } from '../types/github-client';
import { FactoryProjectNotPublicError } from '../errors/factory-project-not-public.error';
import { FactoryUnavailableError } from '../errors/factory-unavailable.error';
import { AssistantProjectsService } from './assistant-projects.service';
import type { LinkFactoryProjectDto } from '../dto/link-factory-project.dto';

@Injectable()
export class FactoryProjectsService {
  private readonly logger = new Logger(FactoryProjectsService.name);

  constructor(
    @Inject(FACTORY_CONFIG) private readonly config: FactoryConfig,
    private readonly database: FactoryDatabaseService,
    private readonly assistantProjects: AssistantProjectsService,
    private readonly github: GitHubClient,
  ) {}

  configuredHosts() {
    return this.config.githubHosts.map((host) => ({
      id: host.id,
      label: host.label,
      webUrl: host.webUrl,
      tokenConfigured: host.available,
    }));
  }

  async list() {
    const publicProjects = await this.assistantProjects.publicProjects();
    const db = this.database.requireDatabase();
    const links = await db.select().from(factoryProjects);
    const byId = new Map(links.map((link) => [link.assistantProjectId, link]));
    const publicIds = new Set(publicProjects.map((project) => project.id));
    const available = publicProjects.map((project) => {
      const link = byId.get(project.id);
      const host = link
        ? this.config.githubHosts.find((item) => item.id === link.hostId)
        : undefined;
      return {
        projectId: project.id,
        name: project.name,
        status: 'public' as const,
        repository: link
          ? {
              hostId: link.hostId,
              owner: link.owner,
              repo: link.repo,
              baseBranch: link.baseBranch,
              label: link.label,
              enabled: link.enabled,
              tokenConfigured: host?.available ?? false,
              hostLabel: host?.label ?? null,
            }
          : null,
      };
    });
    const noLongerPublic = links
      .filter((link) => !publicIds.has(link.assistantProjectId))
      .map((link) => ({
        projectId: link.assistantProjectId,
        name: null,
        status: 'project-not-public' as const,
        repository: null,
      }));
    return [...available, ...noLongerPublic];
  }

  async link(projectId: string, input: LinkFactoryProjectDto) {
    const project = await this.publicProject(projectId);
    const host = this.host(input.hostId);
    this.assertHost(host);
    let readable: boolean;
    try {
      readable = await this.github.repositoryReadable(
        host,
        input.owner,
        input.repo,
      );
    } catch (error) {
      this.logger.warn(
        `Repository check failed project=${projectId} reason=${error instanceof FactoryEgressError ? error.reason : 'error'}`,
      );
      throw new ServiceUnavailableException('Repository check unavailable');
    }
    if (!readable) {
      throw new UnprocessableEntityException(
        'Repository is not readable with the configured token',
      );
    }
    const db = this.database.requireDatabase();
    await db
      .insert(factoryProjects)
      .values({
        assistantProjectId: projectId,
        hostId: host.id,
        owner: input.owner,
        repo: input.repo,
        baseBranch: input.baseBranch,
        label: input.label,
        enabled: true,
      })
      .onConflictDoUpdate({
        target: factoryProjects.assistantProjectId,
        set: {
          hostId: host.id,
          owner: input.owner,
          repo: input.repo,
          baseBranch: input.baseBranch,
          label: input.label,
          enabled: true,
          updatedAt: new Date(),
        },
      });
    return {
      projectId,
      name: project.name,
      hostId: host.id,
      hostLabel: host.label,
      owner: input.owner,
      repo: input.repo,
      baseBranch: input.baseBranch,
      label: input.label,
      tokenConfigured: true,
      repositoryReadable: true,
    };
  }

  async unlink(projectId: string): Promise<void> {
    // No privacy check: a link whose project turned private must stay removable.
    const db = this.database.requireDatabase();
    await db
      .delete(factoryProjects)
      .where(eq(factoryProjects.assistantProjectId, projectId));
  }

  async issues(projectId: string) {
    await this.publicProject(projectId);
    const link = await this.findLink(projectId);
    if (!link || !link.enabled) {
      throw new ServiceUnavailableException('Factory project is not linked');
    }
    const host = this.config.githubHosts.find(
      (candidate) => candidate.id === link.hostId,
    );
    if (!host) throw new ServiceUnavailableException('GitHub host unavailable');
    this.assertHost(host);
    try {
      return await this.github.listOpenIssues(
        host,
        link.owner,
        link.repo,
        link.label,
      );
    } catch (error) {
      this.logger.warn(
        `Issue queue unavailable project=${projectId} reason=${error instanceof FactoryEgressError ? error.reason : 'error'}`,
      );
      throw new FactoryUnavailableError();
    }
  }

  private async publicProject(projectId: string) {
    const projects = await this.assistantProjects.publicProjects();
    const project = projects.find((candidate) => candidate.id === projectId);
    if (!project) throw new FactoryProjectNotPublicError();
    return project;
  }

  private async findLink(projectId: string) {
    const db = this.database.requireDatabase();
    const [link] = await db
      .select()
      .from(factoryProjects)
      .where(eq(factoryProjects.assistantProjectId, projectId));
    return link;
  }

  private host(hostId: string): FactoryGitHubHost {
    const host = this.config.githubHosts.find(
      (candidate) => candidate.id === hostId,
    );
    if (!host) throw new BadRequestException('Unknown GitHub host');
    return host;
  }

  private assertHost(host: FactoryGitHubHost): void {
    if (!host.available || !host.token) {
      throw new ServiceUnavailableException('GitHub host unavailable');
    }
  }
}
