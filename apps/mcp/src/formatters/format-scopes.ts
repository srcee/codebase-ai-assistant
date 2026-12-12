import type { RetrieveScopesResponse } from '@codebase-ai/contracts';
import { singleLine } from '../utils/single-line';

export const NO_SCOPES_LINE =
  'No public projects. Set EXTERNAL_DISCLOSURE_ENABLED=true and make a project public in the web UI to make it searchable.';

/** Names come from the user's files and folders, so they are shown on one line each. */
export function formatScopes(scopes: RetrieveScopesResponse): string {
  if (scopes.projects.length === 0) return NO_SCOPES_LINE;
  return [
    `Public projects (${scopes.projects.length}):`,
    ...scopes.projects.flatMap((project) => [
      '',
      `- ${singleLine(project.name)} id=${project.id}`,
      ...(project.sources.length === 0
        ? ['  (no sources yet)']
        : project.sources.map(
            (source) =>
              `  - ${singleLine(source.name)} [${source.kind}] id=${source.id}`,
          )),
    ]),
  ].join('\n');
}
