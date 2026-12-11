import type { RetrieveScopesResponse } from '@codebase-ai/contracts';
import { faker } from '@codebase-ai/shared-testing';
import { ToolError } from '../errors/tool-error';
import { resolveProject, resolveSources } from './resolve-scope';

const source = (
  name: string,
  kind: 'code_repository' | 'document_collection' = 'code_repository',
) => ({
  id: faker.string.uuid(),
  name,
  kind,
});

const project = (name: string) => ({
  id: faker.string.uuid(),
  name,
  shareableSourceCount: 2,
  excludedSourceCount: 1,
});

describe('resolve scope references', () => {
  const api = source('billing-api');
  const docs = source('Billing Docs', 'document_collection');
  const scopes: RetrieveScopesResponse = {
    sources: [api, docs],
    projects: [project('Billing')],
  };

  it('resolves a source by id', () => {
    expect(resolveSources(scopes, [api.id])).toEqual([api.id]);
  });

  it('resolves a source by name, ignoring case and surrounding spaces', () => {
    expect(resolveSources(scopes, [' BILLING-API ', 'billing docs'])).toEqual([
      api.id,
      docs.id,
    ]);
  });

  it('removes duplicates', () => {
    expect(resolveSources(scopes, [api.name, api.id])).toEqual([api.id]);
  });

  it('resolves a project by name or id', () => {
    const [billing] = scopes.projects;

    expect(resolveProject(scopes, 'billing')).toBe(billing.id);
    expect(resolveProject(scopes, billing.id)).toBe(billing.id);
  });

  it('names the candidates when a source name is ambiguous', () => {
    const twin = source('billing-api', 'document_collection');
    const ambiguous = { ...scopes, sources: [api, twin] };

    const error = (() => {
      try {
        resolveSources(ambiguous, ['billing-api']);
      } catch (caught) {
        return caught as ToolError;
      }
    })();

    expect(error).toBeInstanceOf(ToolError);
    expect(error?.message).toContain('ambiguous');
    expect(error?.message).toContain(`${api.id} (code_repository)`);
    expect(error?.message).toContain(`${twin.id} (document_collection)`);
  });

  it('prefers an exact id over a source that is named like it', () => {
    const lookalike = source(api.id);

    expect(
      resolveSources({ ...scopes, sources: [lookalike, api] }, [api.id]),
    ).toEqual([api.id]);
  });

  it('names the candidates when a project name is ambiguous', () => {
    const first = project('Shared');
    const second = project('shared');

    expect(() =>
      resolveProject({ sources: [], projects: [first, second] }, 'SHARED'),
    ).toThrow(
      `${first.id} (2 public sources); ${second.id} (2 public sources)`,
    );
  });

  it.each([
    ['source', () => resolveSources(scopes, ['nothing-like-this'])],
    ['project', () => resolveProject(scopes, 'nothing-like-this')],
  ])('rejects an unknown %s and points to list_scopes', (_label, resolve) => {
    expect(resolve).toThrow(/Call list_scopes/);
  });
});
