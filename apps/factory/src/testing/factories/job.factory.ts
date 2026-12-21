import { Factory } from 'fishery';
import { faker } from '@codebase-ai/shared-testing';
import type { factoryJobs } from '../../app/database/schema/factory-jobs/table';
import type { factoryProjects } from '../../app/database/schema/factory-projects/table';
import type { factoryUsage } from '../../app/database/schema/factory-usage/table';

export const usageInsertFactory = Factory.define<
  typeof factoryUsage.$inferInsert
>(() => ({
  projectId: faker.string.uuid(),
  role: 'intake',
  connectionId: 'connection-1',
  model: 'model-1',
  promptVersion: 'intake-v1',
  inputTokens: 1000,
  outputTokens: 500,
  durationMs: 1200,
  outcome: 'ok',
  cost: '0.010000',
}));

export const jobInsertFactory = Factory.define<typeof factoryJobs.$inferInsert>(
  ({ sequence }) => ({
    projectId: faker.string.uuid(),
    issueNumber: sequence,
    issueTitle: faker.lorem.sentence(),
    status: 'queued',
    waitReason: 'waiting_for_slot',
  }),
);

export const projectLinkFactory = Factory.define<
  typeof factoryProjects.$inferInsert
>(() => ({
  assistantProjectId: faker.string.uuid(),
  hostId: 'github-com',
  owner: faker.internet.username().replace(/[^A-Za-z0-9]/g, 'a'),
  repo: faker.word.noun().replace(/[^A-Za-z0-9]/g, 'a'),
  baseBranch: 'main',
  label: 'factory',
  enabled: true,
}));
