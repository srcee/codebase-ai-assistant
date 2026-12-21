import { Factory } from 'fishery';
import { faker } from '@codebase-ai/shared-testing';
import {
  loadFactoryConfig,
  type FactoryConfig,
  type FactoryModel,
  type FactoryModelConnection,
} from '../../app/config/factory-config';
import type { ModelCompletion } from '../../app/modules/models/types/model-client';

export const modelFactory = Factory.define<FactoryModel>(() => ({
  id: faker.string.alphanumeric({ length: 10, casing: 'lower' }),
  pricesPerMillion: { input: 3, output: 15, cacheRead: 0.3, cacheWrite: 3.75 },
  estimated: false,
}));

export const modelConnectionFactory = Factory.define<FactoryModelConnection>(
  ({ sequence }) => ({
    id: `connection-${sequence}`,
    label: faker.company.name(),
    protocol: 'openai-chat',
    baseUrl: 'http://127.0.0.1:6655/openai',
    auth: { type: 'bearer', keyEnv: 'TEST_MODEL_KEY' },
    key: faker.string.alphanumeric(40),
    maxConcurrent: 2,
    models: [modelFactory.build()],
    available: true,
  }),
);

export const modelCompletionFactory = Factory.define<ModelCompletion>(() => ({
  text: faker.lorem.sentence(),
  usage: { input: 1000, output: 500, cacheRead: 0, cacheWrite: 0 },
  stopReason: 'end_turn',
}));

export function configWithConnections(
  modelConnections: FactoryModelConnection[],
): FactoryConfig {
  return { ...loadFactoryConfig({}), modelConnections };
}
