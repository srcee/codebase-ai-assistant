import { faker } from '@codebase-ai/shared-testing';
import { FactoryConfigError, loadFactoryConfig } from './factory-config';

const customHostList = (apiUrl: string) =>
  JSON.stringify([
    {
      id: 'test-host',
      label: 'Test host',
      webUrl: 'https://git.example.test',
      apiUrl,
      tokenEnv: 'TEST_GITHUB_TOKEN',
    },
  ]);

describe('loadFactoryConfig', () => {
  it('starts with unavailable hosts when the configured token is missing or a placeholder', () => {
    const config = loadFactoryConfig({
      FACTORY_GITHUB_HOSTS: customHostList('https://api.example.test'),
      TEST_GITHUB_TOKEN: 'change-me',
    });

    expect(config.githubHosts[0].available).toBe(false);
    expect(config.externalDisclosureEnabled).toBe(false);
    expect(config.databaseUrl).toBeUndefined();
  });

  it('does not fail startup when a token environment variable is unset', () => {
    const config = loadFactoryConfig({
      FACTORY_GITHUB_HOSTS: customHostList('https://api.example.test'),
    });

    expect(config.githubHosts[0].available).toBe(false);
  });

  it('accepts a secret for a host without returning it from UI host metadata', () => {
    const token = faker.string.alphanumeric(40);
    const config = loadFactoryConfig({
      FACTORY_GITHUB_HOSTS: customHostList('https://api.example.test/v3'),
      TEST_GITHUB_TOKEN: token,
    });

    expect(config.githubHosts[0].available).toBe(true);
    expect(config.githubHosts[0].token).toBe(token);
  });

  it('rejects non-HTTPS GitHub hosts', () => {
    expect(() =>
      loadFactoryConfig({
        FACTORY_GITHUB_HOSTS: customHostList('http://api.example.test'),
      }),
    ).toThrow(FactoryConfigError);
  });

  it('does not read or expose the assistant database URL', () => {
    const assistantDatabaseUrl = `postgres://assistant:${faker.string.alphanumeric(20)}@localhost/assistant`;
    const config = loadFactoryConfig({ DATABASE_URL: assistantDatabaseUrl });

    expect(config.databaseUrl).toBeUndefined();
    expect(config).not.toHaveProperty('assistantDatabaseUrl');
  });

  it('only accepts the factory role and database in its database URL', () => {
    expect(() =>
      loadFactoryConfig({
        FACTORY_DATABASE_URL: 'postgres://admin:secret@localhost/assistant',
      }),
    ).toThrow(FactoryConfigError);
  });

  it('rejects a database URL that points outside the local database hosts', () => {
    expect(() =>
      loadFactoryConfig({
        FACTORY_DATABASE_URL:
          'postgres://factory:secret@database.example.test/factory',
      }),
    ).toThrow(FactoryConfigError);
  });

  it('rejects a non-loopback listen host', () => {
    expect(() => loadFactoryConfig({ FACTORY_HOST: '0.0.0.0' })).toThrow(
      FactoryConfigError,
    );
  });

  it('defaults to two jobs and one gate at a time', () => {
    const config = loadFactoryConfig({});

    expect(config.maxConcurrentJobs).toBe(2);
    expect(config.maxConcurrentGates).toBe(1);
  });

  it('rejects a job or gate limit below one', () => {
    expect(() =>
      loadFactoryConfig({ FACTORY_MAX_CONCURRENT_JOBS: '0' }),
    ).toThrow(FactoryConfigError);
    expect(() =>
      loadFactoryConfig({ FACTORY_MAX_CONCURRENT_GATES: '0' }),
    ).toThrow(FactoryConfigError);
  });
});
