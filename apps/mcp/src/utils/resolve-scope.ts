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
): string {
  const wanted = reference.trim();
  const byId = candidates.find(
    (candidate) => candidate.id.toLowerCase() === wanted.toLowerCase(),
  );
  if (byId) return byId.id;
  const byName = candidates.filter(
    (candidate) => candidate.name.toLowerCase() === wanted.toLowerCase(),
  );
  if (byName.length === 1) return byName[0].id;
  if (byName.length > 1) {
    throw new ToolError(
      `The ${label} name "${wanted}" is ambiguous. Use one of these ids instead: ${byName.map(describe).join('; ')}.`,
    );
  }
  throw new ToolError(
    `No public ${label} has the name or id "${wanted}". Call list_scopes to see what can be searched.`,
  );
}

const describeSource = (source: RetrieveScopeSource): string =>
  `${source.id} (${source.kind})`;
const describeProject = (project: RetrieveScopeProject): string =>
  `${project.id} (${project.shareableSourceCount} public sources)`;

/** A name or an id; an ambiguous name lists the candidates. */
export function resolveProject(
  scopes: RetrieveScopesResponse,
  reference: string,
): string {
  return resolveOne(scopes.projects, reference, 'project', describeProject);
}

export function resolveSources(
  scopes: RetrieveScopesResponse,
  references: readonly string[],
): string[] {
  return [
    ...new Set(
      references.map((reference) =>
        resolveOne(scopes.sources, reference, 'source', describeSource),
      ),
    ),
  ];
}
