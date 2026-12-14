import { Factory } from 'fishery';
import type { IndexedFileIssue } from '@codebase-ai/contracts';
import { faker } from '../faker';

/** A skipped file by default; override `status` and `reason` for removed or failed ones. */
export const indexedFileIssueFactory = Factory.define<IndexedFileIssue>(
  ({ sequence }) => ({
    relativePath: `src/${faker.word.noun()}-${sequence}.ts`,
    status: 'skipped',
    reason: 'too-large',
  }),
);
