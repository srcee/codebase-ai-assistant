import { faker } from '@codebase-ai/shared-testing';
import type { RetrieveScopeProject } from '@codebase-ai/contracts';
import { loadFactoryConfig } from '../../../config/factory-config';
import { FactoryDatabaseService } from '../../database/database.service';
import { FactoryEgressError } from '../../egress/errors/factory-egress.error';
import { FactoryEgressHttpClient } from '../../egress/services/factory-egress-http-client.service';
import { FactoryProjectNotPublicError } from '../errors/factory-project-not-public.error';
import { AssistantProjectsService } from './assistant-projects.service';
import {
  FactoryProjectsService,
  type FactoryProjectLink,
} from './factory-projects.service';
import {
  GitHubClient,
  type CollaboratorPermission,
} from '../types/github-client';
import type {
  FactoryIssue,
  FactoryIssueDetail,
} from '../types/factory-project';

class NoopGitHubClient extends GitHubClient {
  repositoryReadable = jest.fn(async () => true);
  getIssue = jest.fn(async (): Promise<FactoryIssueDetail | null> => null);
  listOpenIssues = jest.fn(async (): Promise<FactoryIssue[]> => []);
  getIssueComments = jest.fn(async () => []);
  postIssueComment = jest.fn(async () => undefined);
  removeIssueLabel = jest.fn(async () => undefined);
  getLabelActor = jest.fn(async (): Promise<string | null> => null);
  getCollaboratorPermission = jest.fn(
    async (): Promise<CollaboratorPermission> => 'none',
  );
  findPullRequest = jest.fn(async () => null);
  createPullRequest = jest.fn(async () => ({
    number: 1,
    nodeId: 'node',
    url: 'https://example.test/pull/1',
  }));
  markPullRequestReady = jest.fn(async () => undefined);
  addLabels = jest.fn(async () => undefined);
}

describe('FactoryProjectsService label authority', () => {
  const setup = () => {
    const config = loadFactoryConfig({
      GITHUB_COM_TOKEN: faker.string.alphanumeric(40),
    });
    const github = new NoopGitHubClient();
    const projects = new FactoryProjectsService(
      config,
      new FactoryDatabaseService(config),
      new AssistantProjectsService(config, new FactoryEgressHttpClient(config)),
      github,
    );
    const linked = {
      link: buildLink(faker.string.uuid()) as unknown as FactoryProjectLink,
      host: config.githubHosts[0],
    };
    return { github, projects, linked };
  };

  it.each(['admin', 'maintain', 'write', 'triage'] as const)(
    'accepts a label added by someone with %s access',
    async (permission) => {
      const { github, projects, linked } = setup();
      const actor = faker.internet.username();
      github.getLabelActor.mockResolvedValue(actor);
      github.getCollaboratorPermission.mockResolvedValue(permission);

      await expect(projects.isLabelAuthorized(linked, 7)).resolves.toBe(true);

      expect(github.getCollaboratorPermission).toHaveBeenCalledWith(
        linked.host,
        linked.link.owner,
        linked.link.repo,
        actor,
      );
    },
  );

  it.each(['read', 'none'] as const)(
    'refuses a label added by someone with %s access',
    async (permission) => {
      const { github, projects, linked } = setup();
      github.getLabelActor.mockResolvedValue(faker.internet.username());
      github.getCollaboratorPermission.mockResolvedValue(permission);

      await expect(projects.isLabelAuthorized(linked, 7)).resolves.toBe(false);
    },
  );

  it('refuses when no event names who added the label, without asking for a permission', async () => {
    const { github, projects, linked } = setup();

    await expect(projects.isLabelAuthorized(linked, 7)).resolves.toBe(false);

    expect(github.getCollaboratorPermission).not.toHaveBeenCalled();
  });

  it('reports GitHub as unavailable instead of guessing', async () => {
    const { github, projects, linked } = setup();
    github.getLabelActor.mockRejectedValue(new FactoryEgressError('network'));

    await expect(projects.isLabelAuthorized(linked, 7)).rejects.toMatchObject({
      status: 503,
    });
  });
});

describe('FactoryProjectsService privacy checks', () => {
  it('reports the factory unavailable without external disclosure and makes no requests', async () => {
    const config = loadFactoryConfig({});
    const egress = new FactoryEgressHttpClient(config);
    const request = jest.spyOn(egress, 'getAssistantJson');
    const assistant = new AssistantProjectsService(config, egress);

    await expect(assistant.publicProjects()).rejects.toMatchObject({
      status: 503,
    });
    expect(request).not.toHaveBeenCalled();
  });

  it('does not include host tokens in metadata returned to clients', () => {
    const token = faker.string.alphanumeric(40);
    const config = loadFactoryConfig({ GITHUB_COM_TOKEN: token });
    const egress = new FactoryEgressHttpClient(config);
    const assistant = new AssistantProjectsService(config, egress);
    const projects = new FactoryProjectsService(
      config,
      new FactoryDatabaseService(config),
      assistant,
      new NoopGitHubClient(),
    );

    expect(JSON.stringify(projects.configuredHosts())).not.toContain(token);
  });

  it('refuses private or unknown projects before touching the database or GitHub', async () => {
    const config = loadFactoryConfig({
      EXTERNAL_DISCLOSURE_ENABLED: 'true',
      GITHUB_COM_TOKEN: faker.string.alphanumeric(40),
    });
    const egress = new FactoryEgressHttpClient(config);
    const assistant = new AssistantProjectsService(config, egress);
    jest.spyOn(assistant, 'publicProjects').mockResolvedValue([]);
    const database = new FactoryDatabaseService(config);
    const requireDatabase = jest.spyOn(database, 'requireDatabase');
    const github = new NoopGitHubClient();
    const projects = new FactoryProjectsService(
      config,
      database,
      assistant,
      github,
    );
    const projectId = faker.string.uuid();

    await expect(
      projects.link(projectId, {
        hostId: 'github-com',
        owner: faker.internet.username(),
        repo: faker.word.noun(),
        baseBranch: 'main',
        label: 'factory',
      }),
    ).rejects.toBeInstanceOf(FactoryProjectNotPublicError);
    await expect(projects.issues(projectId)).rejects.toBeInstanceOf(
      FactoryProjectNotPublicError,
    );

    expect(requireDatabase).not.toHaveBeenCalled();
    expect(github.repositoryReadable).not.toHaveBeenCalled();
    expect(github.listOpenIssues).not.toHaveBeenCalled();
  });
});

function buildLink(assistantProjectId: string) {
  return {
    assistantProjectId,
    hostId: 'github-com',
    owner: faker.internet.username(),
    repo: faker.word.noun(),
    baseBranch: 'main',
    label: 'factory',
    enabled: true,
  };
}

function buildPublicProject(): RetrieveScopeProject {
  return { id: faker.string.uuid(), name: faker.word.noun(), sources: [] };
}

function build(options: {
  links?: ReturnType<typeof buildLink>[];
  publicProjects?: RetrieveScopeProject[];
  github?: NoopGitHubClient;
}) {
  const config = loadFactoryConfig({
    EXTERNAL_DISCLOSURE_ENABLED: 'true',
    GITHUB_COM_TOKEN: faker.string.alphanumeric(40),
  });
  const assistant = new AssistantProjectsService(
    config,
    new FactoryEgressHttpClient(config),
  );
  jest
    .spyOn(assistant, 'publicProjects')
    .mockResolvedValue(options.publicProjects ?? []);
  const where = jest.fn(async () => undefined);
  const database = new FactoryDatabaseService(config);
  jest.spyOn(database, 'requireDatabase').mockReturnValue({
    select: () => ({ from: async () => options.links ?? [] }),
    delete: () => ({ where }),
  } as never);
  const github = options.github ?? new NoopGitHubClient();
  return {
    projects: new FactoryProjectsService(config, database, assistant, github),
    github,
    where,
  };
}

describe('FactoryProjectsService linking', () => {
  const input = {
    hostId: 'github-com',
    owner: 'acme',
    repo: 'app',
    baseBranch: 'main',
    label: 'factory',
  };

  it('reports a linked project that turned private as project-not-public', async () => {
    const projectId = faker.string.uuid();
    const { projects } = build({ links: [buildLink(projectId)] });

    await expect(projects.list()).resolves.toEqual([
      {
        projectId,
        name: null,
        status: 'project-not-public',
        repository: null,
      },
    ]);
  });

  it('removes a link even when its project is no longer public', async () => {
    const { projects, where } = build({ publicProjects: [] });

    await projects.unlink(faker.string.uuid());

    expect(where).toHaveBeenCalledTimes(1);
  });

  it('answers 400 for an unknown host', async () => {
    const project = buildPublicProject();
    const { projects } = build({ publicProjects: [project] });

    await expect(
      projects.link(project.id, { ...input, hostId: 'missing' }),
    ).rejects.toMatchObject({ status: 400 });
  });

  it('answers 422 when the repository is not readable', async () => {
    const project = buildPublicProject();
    const github = new NoopGitHubClient();
    github.repositoryReadable.mockResolvedValue(false);
    const { projects, where } = build({ publicProjects: [project], github });

    await expect(projects.link(project.id, input)).rejects.toMatchObject({
      status: 422,
    });
    expect(where).not.toHaveBeenCalled();
  });
});
