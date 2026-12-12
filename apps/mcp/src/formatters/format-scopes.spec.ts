import {
  faker,
  retrieveScopeProjectFactory,
  retrieveScopeSourceFactory,
} from '@codebase-ai/shared-testing';
import { formatScopes, NO_SCOPES_LINE } from './format-scopes';

describe('formatScopes', () => {
  it('explains how to share a project when none is public', () => {
    expect(formatScopes({ projects: [] })).toBe(NO_SCOPES_LINE);
  });

  it('lists each project with its sources, kinds, and ids', () => {
    const code = retrieveScopeSourceFactory.build({
      name: 'billing-api',
      kind: 'code_repository',
    });
    const docs = retrieveScopeSourceFactory.build({
      name: 'Billing Docs',
      kind: 'document_collection',
    });
    const project = retrieveScopeProjectFactory.build({
      name: 'Billing',
      sources: [code, docs],
    });

    const text = formatScopes({ projects: [project] });

    expect(text).toContain(`- Billing id=${project.id}`);
    expect(text).toContain(`  - billing-api [code_repository] id=${code.id}`);
    expect(text).toContain(
      `  - Billing Docs [document_collection] id=${docs.id}`,
    );
  });

  it('says so when a public project has no sources', () => {
    const project = retrieveScopeProjectFactory.build({ sources: [] });

    expect(formatScopes({ projects: [project] })).toContain('(no sources yet)');
  });

  it('keeps each name on one line', () => {
    const project = retrieveScopeProjectFactory.build({
      name: 'a\nb',
      sources: [
        retrieveScopeSourceFactory.build({
          id: faker.string.uuid(),
          name: 'c\nd',
          kind: 'document_collection',
        }),
      ],
    });

    const text = formatScopes({ projects: [project] });

    expect(text).toContain('- a b id=');
    expect(text).toContain('  - c d [document_collection]');
  });
});
