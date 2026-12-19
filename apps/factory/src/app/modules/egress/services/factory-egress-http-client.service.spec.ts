import { faker } from '@codebase-ai/shared-testing';
import {
  type FactoryGitHubHost,
  loadFactoryConfig,
} from '../../../config/factory-config';
import { FactoryEgressHttpClient } from './factory-egress-http-client.service';

function hostById(hosts: FactoryGitHubHost[], id: string): FactoryGitHubHost {
  const host = hosts.find((candidate) => candidate.id === id);
  if (!host) throw new Error(`Configured host ${id} missing`);
  return host;
}

describe('FactoryEgressHttpClient', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('refuses hosts outside the configured list and hosts without a token', async () => {
    const config = loadFactoryConfig({
      GITHUB_COM_TOKEN: faker.string.alphanumeric(40),
    });
    const client = new FactoryEgressHttpClient(config);
    const fetch = jest.spyOn(global, 'fetch');
    const known = hostById(config.githubHosts, 'github-com');
    const unconfigured = hostById(config.githubHosts, 'github-tools-sap');

    await expect(
      client.getGitHubJson(
        { ...known, id: 'outside', apiUrl: 'https://outside.example.test' },
        '/repos/acme/app',
      ),
    ).rejects.toMatchObject({ reason: 'blocked' });
    await expect(
      client.getGitHubJson(unconfigured, '/repos/acme/app'),
    ).rejects.toMatchObject({ reason: 'blocked' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('sends only the token configured for the requested host', async () => {
    const dotComToken = faker.string.alphanumeric(40);
    const enterpriseToken = faker.string.alphanumeric(40);
    const config = loadFactoryConfig({
      GITHUB_COM_TOKEN: dotComToken,
      GITHUB_TOOLS_SAP_TOKEN: enterpriseToken,
    });
    const client = new FactoryEgressHttpClient(config);
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 200 }));
    const enterprise = hostById(config.githubHosts, 'github-tools-sap');

    await client.getGitHubJson(
      { ...enterprise, token: dotComToken },
      '/repos/acme/app',
    );

    const headers = fetch.mock.calls[0][1]?.headers as Record<string, string>;
    expect(headers['authorization']).toBe(`Bearer ${enterpriseToken}`);
  });

  it('preserves a configured GitHub Enterprise API path prefix and rejects redirects', async () => {
    const token = faker.string.alphanumeric(40);
    const config = loadFactoryConfig({ GITHUB_TOOLS_SAP_TOKEN: token });
    const client = new FactoryEgressHttpClient(config);
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 200 }));
    const host = hostById(config.githubHosts, 'github-tools-sap');

    await client.getGitHubJson(host, '/repos/acme/app');

    expect(String(fetch.mock.calls[0][0])).toBe(
      'https://github.tools.sap/api/v3/repos/acme/app',
    );
    expect(fetch.mock.calls[0][1]?.redirect).toBe('error');
  });

  it.each([401, 404])(
    'does not include response bodies or tokens in GitHub %i errors',
    async (status) => {
      const token = faker.string.alphanumeric(40);
      const responseSecret = faker.string.alphanumeric(48);
      const config = loadFactoryConfig({ GITHUB_COM_TOKEN: token });
      const client = new FactoryEgressHttpClient(config);
      jest
        .spyOn(global, 'fetch')
        .mockResolvedValue(new Response(responseSecret, { status }));

      let message = '';
      try {
        await client.getGitHubJson(config.githubHosts[0], '/repos/acme/app');
      } catch (error) {
        message = error instanceof Error ? error.message : '';
      }

      expect(message).not.toContain(token);
      expect(message).not.toContain(responseSecret);
    },
  );
});
