import { faker } from '@codebase-ai/shared-testing';
import { loadFactoryConfig } from '../../../config/factory-config';
import { FactoryDatabaseService } from '../../database/database.service';
import { FactoryEgressHttpClient } from '../../egress/services/factory-egress-http-client.service';
import { FactoryProjectNotPublicError } from '../errors/factory-project-not-public.error';
import { AssistantProjectsService } from './assistant-projects.service';
import { FactoryProjectsService } from './factory-projects.service';
import { GitHubClient } from '../types/github-client';
import type { FactoryIssue } from '../types/factory-project';

class NoopGitHubClient extends GitHubClient {
  repositoryReadable = jest.fn(async () => true);
  listOpenIssues = jest.fn(async (): Promise<FactoryIssue[]> => []);
}

describe('FactoryProjectsService privacy checks', () => {
  it('reports the factory unavailable without external disclosure and makes no requests', async () => {
    const config = loadFactoryConfig({});
    const egress = new FactoryEgressHttpClient(config);
    const request = jest.spyOn(egress, 'getJson');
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
      egress,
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
      egress,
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
