import { Factory } from 'fishery';
import type {
  GrepFileCount,
  GrepMatch,
  GrepResponse,
  RetrieveScopeProject,
  RetrieveScopeSource,
  RetrievedEvidence,
} from '@codebase-ai/contracts';
import { faker } from '../faker';

export const retrieveScopeSourceFactory = Factory.define<RetrieveScopeSource>(
  ({ sequence }) => ({
    id: faker.string.uuid(),
    name: `${faker.word.noun()}-${sequence}`,
    kind: 'code_repository',
  }),
);

export const retrieveScopeProjectFactory = Factory.define<RetrieveScopeProject>(
  ({ sequence }) => ({
    id: faker.string.uuid(),
    name: `${faker.word.noun()}-${sequence}`,
    sources: [retrieveScopeSourceFactory.build()],
  }),
);

export const retrievedEvidenceFactory = Factory.define<RetrievedEvidence>(
  ({ sequence }) => ({
    projectId: faker.string.uuid(),
    projectName: `${faker.word.noun()}-${sequence}`,
    sourceId: faker.string.uuid(),
    sourceName: `${faker.word.noun()}-${sequence}`,
    sourceKind: 'code_repository',
    relativePath: `src/${faker.word.noun()}-${sequence}.ts`,
    title: null,
    contentKind: 'code',
    locator: { kind: 'lines', startLine: 3, endLine: 9 },
    location: 'L3-L9',
    content: faker.lorem.sentence(),
  }),
);

export const grepMatchFactory = Factory.define<GrepMatch>(({ sequence }) => ({
  projectId: faker.string.uuid(),
  projectName: `${faker.word.noun()}-${sequence}`,
  sourceId: faker.string.uuid(),
  sourceName: `${faker.word.noun()}-${sequence}`,
  relativePath: `src/${faker.word.noun()}-${sequence}.ts`,
  line: faker.number.int({ min: 1, max: 500 }),
  text: faker.lorem.sentence(),
}));

export const grepFileCountFactory = Factory.define<GrepFileCount>(
  ({ sequence }) => ({
    projectId: faker.string.uuid(),
    projectName: `${faker.word.noun()}-${sequence}`,
    sourceId: faker.string.uuid(),
    sourceName: `${faker.word.noun()}-${sequence}`,
    relativePath: `src/${faker.word.noun()}-${sequence}.ts`,
    hits: faker.number.int({ min: 1, max: 20 }),
  }),
);

export const grepResponseFactory = Factory.define<GrepResponse>(() => ({
  matches: [],
  totalHits: 0,
  fileCount: 0,
  truncated: false,
  files: [],
  searchedFiles: faker.number.int({ min: 1, max: 200 }),
  skippedPaths: 0,
  failedFiles: 0,
}));
