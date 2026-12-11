import type { RetrieveScopesResponse } from '@codebase-ai/contracts';
import { singleLine } from '../utils/single-line';

export const NO_SCOPES_LINE =
  'No public sources. Set EXTERNAL_DISCLOSURE_ENABLED=true and mark a source public in the web UI to make it searchable.';

/** Names come from the user's files and folders, so they are shown on one line each. */
export function formatScopes(scopes: RetrieveScopesResponse): string {
  if (scopes.sources.length === 0) return NO_SCOPES_LINE;
  return [
    `Public sources (${scopes.sources.length}):`,
    ...scopes.sources.map(
      (source) =>
        `- ${singleLine(source.name)} [${source.kind}] id=${source.id}`,
    ),
    '',
    `Projects with public sources (${scopes.projects.length}):`,
    ...scopes.projects.map(
      (project) =>
        `- ${singleLine(project.name)}: ${project.shareableSourceCount} public, ${project.excludedSourceCount} private (excluded) id=${project.id}`,
    ),
  ].join('\n');
}
