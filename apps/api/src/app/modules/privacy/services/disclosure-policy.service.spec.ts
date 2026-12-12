import type { DatabaseService } from '@codebase-ai/server-database';
import { testConfig } from '@codebase-ai/server-testing';
import { faker } from '@codebase-ai/shared-testing';
import { DisclosurePolicyService } from './disclosure-policy.service';

// A database that fails on any use proves a decision was made without reading sources.
const unreachableDatabase = {
  get db(): never {
    throw new Error('database must not be read');
  },
} as unknown as DatabaseService;

describe('DisclosurePolicyService without disclosure enabled', () => {
  const policy = new DisclosurePolicyService(unreachableDatabase, testConfig());

  it('discloses nothing and counts every requested source as excluded', async () => {
    const ids = [faker.string.uuid(), faker.string.uuid()];
    await expect(
      policy.disclosableSources('external_client', ids),
    ).resolves.toEqual({ sourceIds: [], excludedCount: 2 });
  });

  it('counts a repeated id once', async () => {
    const id = faker.string.uuid();
    await expect(
      policy.disclosableSources('external_client', [id, id]),
    ).resolves.toEqual({ sourceIds: [], excludedCount: 1 });
  });

  it('returns an empty result for no sources', async () => {
    await expect(
      policy.disclosableSources('external_client', []),
    ).resolves.toEqual({ sourceIds: [], excludedCount: 0 });
  });

  it('lists no projects without reading the database', async () => {
    await expect(
      policy.disclosableProjects('external_client'),
    ).resolves.toEqual([]);
  });

  it('does not accept an unlisted destination', async () => {
    // @ts-expect-error hosted_inference is not a destination yet
    await policy.disclosableSources('hosted_inference', []);
  });
});
