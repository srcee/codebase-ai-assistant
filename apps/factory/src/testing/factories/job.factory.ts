import { Factory } from 'fishery';
import { faker } from '@codebase-ai/shared-testing';
import type { factoryJobs } from '../../app/database/schema/factory-jobs/table';
import type { factoryProjects } from '../../app/database/schema/factory-projects/table';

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
