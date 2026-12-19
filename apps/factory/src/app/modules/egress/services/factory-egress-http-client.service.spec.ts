import { faker } from '@codebase-ai/shared-testing';
import { loadFactoryConfig } from '../../../config/factory-config';
import { FactoryEgressHttpClient } from './factory-egress-http-client.service';

describe('FactoryEgressHttpClient', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('refuses origins outside the configured GitHub hosts and loopback API', async () => {
    const client = new FactoryEgressHttpClient(loadFactoryConfig());
    const fetch = jest.spyOn(global, 'fetch');

    await expect(
      client.getJson('https://outside.example.test', '/repos/acme/app'),
    ).rejects.toMatchObject({ reason: 'blocked' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('preserves a configured GitHub Enterprise API path prefix and rejects redirects', async () => {
    const token = faker.string.alphanumeric(40);
    const config = loadFactoryConfig({ GITHUB_TOOLS_SAP_TOKEN: token });
    const client = new FactoryEgressHttpClient(config);
    const fetch = jest
      .spyOn(global, 'fetch')
      .mockResolvedValue(new Response('{}', { status: 200 }));
    const host = config.githubHosts.find(
      (candidate) => candidate.id === 'github-tools-sap',
    );
    if (!host) throw new Error('Configured Enterprise host missing');

    await client.getJson(host.apiUrl, '/repos/acme/app', { token });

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
        await client.getJson(config.githubHosts[0].apiUrl, '/repos/acme/app', {
          token,
        });
      } catch (error) {
        message = error instanceof Error ? error.message : '';
      }

      expect(message).not.toContain(token);
      expect(message).not.toContain(responseSecret);
    },
  );
});
