import type {
  RetrieveScopeProject,
  RetrieveScopesResponse,
  RetrieveScopeSource,
} from '@codebase-ai/contracts';
import { ToolError } from '../errors/tool-error';

interface Named {
  id: string;
  name: string;
}

function resolveOne<T extends Named>(
  candidates: readonly T[],
  reference: string,
  label: string,
  describe: (candidate: T) => string,
  hint: string,
): T {
  const wanted = reference.trim().toLowerCase();
  const byId = candidates.find(
    (candidate) => candidate.id.toLowerCase() === wanted,
  );
  if (byId) return byId;
  const byName = candidates.filter(
    (candidate) => candidate.name.toLowerCase() === wanted,
  );
  if (byName.length === 1) return byName[0];
  if (byName.length > 1) {
    throw new ToolError(
      `The ${label} name "${reference.trim()}" is ambiguous. Use one of these ids instead: ${byName.map(describe).join('; ')}.`,
    );
  }
  throw new ToolError(
    `No public ${label} has the name or id "${reference.trim()}". ${hint}`,
  );
}

const describeSource = (source: RetrieveScopeSource): string =>
  `${source.id} (${source.kind})`;
const describeProject = (project: RetrieveScopeProject): string =>
  `${project.id} (${project.sources.length} sources)`;

/** A name or an id; an ambiguous name lists the candidates. */
export function resolveProject(
  scopes: RetrieveScopesResponse,
  reference: string,
): RetrieveScopeProject {
  return resolveOne(
    scopes.projects,
    reference,
    'project',
    describeProject,
    'Call list_scopes to see what can be searched.',
  );
}

/** Names and ids are looked up inside the project only. */
export function resolveSources(
  project: RetrieveScopeProject,
  references: readonly string[],
): string[] {
  return [
    ...new Set(
      references.map(
        (reference) =>
          resolveOne(
            project.sources,
            reference,
            'source',
            describeSource,
            `Call list_scopes to see the sources of the project "${project.name}".`,
          ).id,
      ),
    ),
  ];
}
