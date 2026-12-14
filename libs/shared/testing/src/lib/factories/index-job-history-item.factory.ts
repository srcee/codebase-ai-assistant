import { Factory } from 'fishery';
import type {
  IndexJobHistoryItem,
  IndexJobHistoryResponse,
} from '@codebase-ai/contracts';
import { indexJobResponseFactory } from './index-job-response.factory';

/** A finished run that removed nothing by default. */
export const indexJobHistoryItemFactory = Factory.define<IndexJobHistoryItem>(
  () => ({
    job: indexJobResponseFactory.build(),
    filesRemoved: 0,
  }),
);

export const indexJobHistoryResponseFactory =
  Factory.define<IndexJobHistoryResponse>(() => ({
    items: [indexJobHistoryItemFactory.build()],
  }));
