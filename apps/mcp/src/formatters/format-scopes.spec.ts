import type { RetrieveScopesResponse } from '@codebase-ai/contracts';
import { faker } from '@codebase-ai/shared-testing';
import { formatScopes, NO_SCOPES_LINE } from './format-scopes';

describe('formatScopes', () => {
  it('explains how to share a source when none is public', () => {
    expect(formatScopes({ sources: [], projects: [] })).toBe(NO_SCOPES_LINE);
  });

  it('lists sources and projects with their ids and counts', () => {
    const scopes: RetrieveScopesResponse = {
      sources: [
        {
          id: faker.string.uuid(),
          name: 'billing-api',
          kind: 'code_repository',
        },
      ],
      projects: [
        {
          id: faker.string.uuid(),
          name: 'Billing',
          shareableSourceCount: 1,
          excludedSourceCount: 2,
        },
      ],
    };

    const text = formatScopes(scopes);

    expect(text).toContain(
      `- billing-api [code_repository] id=${scopes.sources[0].id}`,
    );
    expect(text).toContain(
      `- Billing: 1 public, 2 private (excluded) id=${scopes.projects[0].id}`,
    );
  });

  it('keeps each name on one line', () => {
    const text = formatScopes({
      sources: [
        { id: faker.string.uuid(), name: 'a\nb', kind: 'document_collection' },
      ],
      projects: [],
    });

    expect(text).toContain('- a b [document_collection]');
  });
});
