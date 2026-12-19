import { gitHubIssueFactory } from '@codebase-ai/server-testing';
import { faker } from '@codebase-ai/shared-testing';
import { loadFactoryConfig } from '../../../config/factory-config';
import { FactoryEgressHttpClient } from '../../egress/services/factory-egress-http-client.service';
import { GitHubRestAdapter } from './github-rest.adapter';

describe('GitHubRestAdapter', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('paginates, excludes pull requests, and filters exact issue labels', async () => {
    const config = loadFactoryConfig({
      GITHUB_COM_TOKEN: faker.string.alphanumeric(40),
    });
    const host = config.githubHosts.find(
      (candidate) => candidate.id === 'github-com',
    );
    if (!host) throw new Error('Configured GitHub host missing');

    const firstPage = Array.from({ length: 100 }, () =>
      gitHubIssueFactory.build({ labels: [{ name: 'other' }] }),
    );
    const matching = gitHubIssueFactory.build({
      labels: [{ name: 'factory' }],
    });
    const otherLabel = gitHubIssueFactory.build({
      labels: [{ name: 'Factory' }],
    });
    const pullRequest = gitHubIssueFactory.build({
      labels: [{ name: 'factory' }],
      pull_request: { url: faker.internet.url() },
    });
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(
        new Response(JSON.stringify(firstPage), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([matching, otherLabel, pullRequest]), {
          status: 200,
        }),
      );
    const client = new FactoryEgressHttpClient(config);
    const adapter = new GitHubRestAdapter(client);

    const issues = await adapter.listOpenIssues(
      host,
      'owner',
      'repo',
      'factory',
    );

    expect(issues).toEqual([
      {
        number: matching.number,
        title: matching.title,
        author: matching.user.login,
        labels: ['factory'],
        url: `https://github.com/owner/repo/issues/${matching.number}`,
        updatedAt: matching.updated_at,
      },
    ]);
    expect(String(fetch.mock.calls[0][0])).toContain('page=1');
    expect(String(fetch.mock.calls[1][0])).toContain('page=2');
  });
});
