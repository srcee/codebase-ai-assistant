import {
  retrieveScopeProjectFactory,
  retrieveScopeSourceFactory,
} from '@codebase-ai/shared-testing';
import type { RetrieveScopesResponse } from '@codebase-ai/contracts';
import { ToolError } from '../errors/tool-error';
import { resolveProject, resolveSources } from './resolve-scope';

const source = (
  name: string,
  kind: 'code_repository' | 'document_collection' = 'code_repository',
) => retrieveScopeSourceFactory.build({ name, kind });

const messageOf = (action: () => unknown): string => {
  try {
    action();
  } catch (caught) {
    expect(caught).toBeInstanceOf(ToolError);
    return (caught as ToolError).message;
  }
  throw new Error('Expected an error.');
};

describe('resolve scope references', () => {
  const api = source('billing-api');
  const docs = source('Billing Docs', 'document_collection');
  const billing = retrieveScopeProjectFactory.build({
    name: 'Billing',
    sources: [api, docs],
  });
  const scopes: RetrieveScopesResponse = { projects: [billing] };

  it('resolves a source by id', () => {
    expect(resolveSources(billing, [api.id])).toEqual([api.id]);
  });

  it('resolves a source by name, ignoring case and surrounding spaces', () => {
    expect(resolveSources(billing, [' BILLING-API ', 'billing docs'])).toEqual([
      api.id,
      docs.id,
    ]);
  });

  it('removes duplicates', () => {
    expect(resolveSources(billing, [api.name, api.id])).toEqual([api.id]);
  });

  it('looks sources up inside the chosen project only', () => {
    const other = retrieveScopeProjectFactory.build({
      sources: [source('orders-api')],
    });

    const message = messageOf(() => resolveSources(billing, ['orders-api']));

    expect(message).toContain('No public source');
    expect(message).toContain('Billing');
    expect(resolveSources(other, ['orders-api'])).toEqual([
      other.sources[0].id,
    ]);
  });

  it('resolves a project by name or id', () => {
    expect(resolveProject(scopes, 'billing')).toBe(billing);
    expect(resolveProject(scopes, billing.id)).toBe(billing);
  });

  it('names the candidates when a source name is ambiguous', () => {
    const twin = source('billing-api', 'document_collection');
    const ambiguous = { ...billing, sources: [api, twin] };

    const message = messageOf(() => resolveSources(ambiguous, ['billing-api']));

    expect(message).toContain('ambiguous');
    expect(message).toContain(`${api.id} (code_repository)`);
    expect(message).toContain(`${twin.id} (document_collection)`);
  });

  it('prefers an exact id over a source that is named like it', () => {
    const lookalike = source(api.id);

    expect(
      resolveSources({ ...billing, sources: [lookalike, api] }, [api.id]),
    ).toEqual([api.id]);
  });

  it('names the candidates when a project name is ambiguous', () => {
    const first = retrieveScopeProjectFactory.build({ name: 'Shared' });
    const second = retrieveScopeProjectFactory.build({ name: 'shared' });

    expect(() =>
      resolveProject({ projects: [first, second] }, 'SHARED'),
    ).toThrow(`${first.id} (1 sources); ${second.id} (1 sources)`);
  });

  it.each([
    ['source', () => resolveSources(billing, ['nothing-like-this'])],
    ['project', () => resolveProject(scopes, 'nothing-like-this')],
  ])('rejects an unknown %s and points to list_scopes', (_label, resolve) => {
    expect(resolve).toThrow(/Call list_scopes/);
  });
});
