import { faker } from '@codebase-ai/shared-testing';
import { Factory } from 'fishery';
import type {
  FactoryConnectionModel,
  FactoryIssue,
  FactoryJob,
  FactoryJobArtifact,
  FactoryJobDetail,
  FactoryJobEvent,
  FactoryJobRound,
  FactoryJobStepCost,
  FactoryModelConnection,
  FactoryProjectSettings,
  FactoryRoleModel,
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
  costUsd: 0,
  runRequested: false,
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
    trigger: 'initial',
    gateResult: 'pass',
    builderExit: null,
    headSha: null,
    diffStats: null,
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
    evidencePaths: null,
    filesLikelyTouched: null,
    createdAt: faker.date.recent().toISOString(),
  }),
);

export const factoryJobStepCostFactory = Factory.define<FactoryJobStepCost>(
  () => ({
    role: 'intake',
    connectionId: 'hyperspace-anthropic',
    model: 'claude-sonnet',
    promptVersion: 'intake-v1',
    calls: 1,
    costUsd: 0.0123,
    costEstimated: false,
  }),
);

export const factoryConnectionModelFactory =
  Factory.define<FactoryConnectionModel>(({ sequence }) => ({
    id: `model-${sequence}`,
    pricesPerMillion: {
      input: 3,
      output: 15,
      cacheRead: 0.3,
      cacheWrite: 3.75,
    },
    estimated: false,
  }));

export const factoryModelConnectionFactory =
  Factory.define<FactoryModelConnection>(({ sequence }) => ({
    id: `connection-${sequence}`,
    label: `Connection ${sequence}`,
    protocol: 'openai-chat',
    models: [factoryConnectionModelFactory.build()],
  }));

export const factoryRoleModelFactory = Factory.define<FactoryRoleModel>(() => ({
  role: 'spec_writer',
  connectionId: 'connection-1',
  model: 'model-1',
}));

export const factoryJobDetailFactory = Factory.define<FactoryJobDetail>(() => ({
  job: factoryJobFactory.build(),
  prUrl: null,
  events: [factoryJobEventFactory.build()],
  rounds: [],
  artifacts: [],
  costUsd: 0,
  stepCosts: [],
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
    defaultConnectionId: null,
    defaultModel: null,
    budgetUsd: null,
    autoStart: false,
    maxRounds: 3,
    reviewSecurity: true,
    reviewUx: true,
    reviewUi: true,
    builderRuntime: null,
    runtimeTimeoutSeconds: 1800,
    runtimeMaxTurns: 60,
    updatedAt: null,
  }),
);
