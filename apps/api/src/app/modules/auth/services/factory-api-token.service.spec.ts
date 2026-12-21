import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  createSandbox,
  type Sandbox,
  testConfig,
} from '@codebase-ai/server-testing';
import { faker } from '@codebase-ai/shared-testing';
import { ApiTokenService } from './api-token.service';
import { FactoryApiTokenService } from './factory-api-token.service';

describe('FactoryApiTokenService', () => {
  let box: Sandbox;

  beforeEach(() => {
    box = createSandbox('caa-factory-token-');
  });
  afterEach(() => box.dispose());

  it('keeps its own token file, separate from the API token', () => {
    const env = {
      API_TOKEN_FILE: join(box.root, 'api.secret'),
      FACTORY_API_TOKEN_FILE: join(box.root, 'factory.secret'),
    };
    const api = new ApiTokenService(testConfig(env));
    const factory = new FactoryApiTokenService(testConfig(env));
    api.onModuleInit();
    factory.onModuleInit();
    const apiToken = readFileSync(env.API_TOKEN_FILE, 'utf8').trim();
    const factoryToken = readFileSync(
      env.FACTORY_API_TOKEN_FILE,
      'utf8',
    ).trim();

    expect(factory.matches(factoryToken)).toBe(true);
    expect(factory.matches(apiToken)).toBe(false);
    expect(api.matches(factoryToken)).toBe(false);
    expect(factory.matches(faker.string.alphanumeric(43))).toBe(false);
  });

  it('rejects everything before it has started', () => {
    const factory = new FactoryApiTokenService(
      testConfig({ FACTORY_API_TOKEN_FILE: join(box.root, 'factory.secret') }),
    );

    expect(factory.matches(faker.string.alphanumeric(43))).toBe(false);
  });
});
