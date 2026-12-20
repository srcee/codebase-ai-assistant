import { faker } from '@codebase-ai/shared-testing';
import { Factory } from 'fishery';
import type {
  FactoryIssue,
  FactoryJob,
  FactoryJobArtifact,
  FactoryJobDetail,
  FactoryJobEvent,
  FactoryJobRound,
  FactoryProjectSettings,
} from '../app/api/factory';

export const factoryIssueFactory = Factory.define<FactoryIssue>(
  ({ sequence }) => ({
    number: sequence,
    title: faker.lorem.sentence(),
    author: faker.internet.username(),
    labels: ['factory'],
    url: `https://github.com/acme/app/issues/${sequence}`,
    updatedAt: faker.date.recent().toISOString(),
  }),
);

export const factoryJobFactory = Factory.define<FactoryJob>(({ sequence }) => ({
  id: faker.string.uuid(),
  projectId: faker.string.uuid(),
  issueNumber: sequence,
  issueTitle: faker.lorem.sentence(),
  status: 'build',
  waitReason: null,
  risk: null,
  surfaces: [],
  branch: `factory/${sequence}-work`,
  prNumber: null,
  roundCount: 0,
  diskUsageBytes: null,
  createdAt: faker.date.recent().toISOString(),
  updatedAt: faker.date.recent().toISOString(),
  startedAt: faker.date.recent().toISOString(),
  finishedAt: null,
}));

export const factoryJobEventFactory = Factory.define<FactoryJobEvent>(() => ({
  id: faker.string.uuid(),
  fromStatus: 'queued',
  toStatus: 'build',
  waitReason: null,
  actor: 'system',
  reasonCode: 'started',
  note: null,
  createdAt: faker.date.recent().toISOString(),
}));

export const factoryJobRoundFactory = Factory.define<FactoryJobRound>(
  ({ sequence }) => ({
    id: faker.string.uuid(),
    roundNumber: sequence,
    gateResult: 'pass',
    startedAt: faker.date.recent().toISOString(),
    finishedAt: faker.date.recent().toISOString(),
  }),
);

export const factoryJobArtifactFactory = Factory.define<FactoryJobArtifact>(
  () => ({
    id: faker.string.uuid(),
    roundId: null,
    kind: 'checks',
    verdict: 'pass',
    body: '## Checks: Passed\n\n- Exit code: 0\n',
    createdAt: faker.date.recent().toISOString(),
  }),
);

export const factoryJobDetailFactory = Factory.define<FactoryJobDetail>(() => ({
  job: factoryJobFactory.build(),
  events: [factoryJobEventFactory.build()],
  rounds: [],
  artifacts: [],
}));

export const factorySettingsFactory = Factory.define<FactoryProjectSettings>(
  () => ({
    projectId: faker.string.uuid(),
    concurrency: 1,
    checksCommand: '',
    checkTimeoutSeconds: 900,
    checkEnvironment: {},
    protectedPaths: [],
    worktreeRetentionHours: 24,
    updatedAt: null,
  }),
);
