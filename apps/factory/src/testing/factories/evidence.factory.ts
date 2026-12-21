import { Factory } from 'fishery';
import type { RetrievedEvidence } from '@codebase-ai/contracts';
import { faker } from '@codebase-ai/shared-testing';

export const retrievedEvidenceFactory = Factory.define<RetrievedEvidence>(
  () => ({
    projectId: faker.string.uuid(),
    projectName: faker.word.noun(),
    sourceId: faker.string.uuid(),
    sourceName: faker.word.noun(),
    sourceKind: 'code_repository',
    relativePath: `src/${faker.system.commonFileName('ts')}`,
    title: null,
    contentKind: 'code',
    locator: { kind: 'lines', startLine: 1, endLine: 10 },
    location: 'L1-L10',
    content: faker.lorem.paragraph(),
  }),
);
