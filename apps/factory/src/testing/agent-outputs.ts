import { faker } from '@codebase-ai/shared-testing';

export const intakeOutput = (overrides: Record<string, unknown> = {}): string =>
  JSON.stringify({
    verdict: 'ACCEPT',
    summary: faker.lorem.sentence(),
    risk: 'low',
    surfaces: ['api'],
    ...overrides,
  });

export const specOutput = (
  filesLikelyTouched: string[] = ['src/a.ts'],
): string =>
  JSON.stringify({
    goal: faker.lorem.sentence(),
    scope: faker.lorem.sentence(),
    acceptanceCriteria: [faker.lorem.sentence()],
    filesLikelyTouched,
    testPlan: faker.lorem.sentence(),
    outOfScope: faker.lorem.sentence(),
  });
