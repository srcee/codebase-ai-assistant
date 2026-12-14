import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { RetrieveRequest } from '@codebase-ai/contracts';
import type { ApiClient } from '../api-client/api-client';
import { ToolError } from '../errors/tool-error';
import { formatSearchResult } from '../formatters/format-search-result';
import { resolveProject, resolveSources } from '../utils/resolve-scope';
import { runTool } from '../utils/run-tool';

const reference = z.string().trim().min(1).max(200);

export function registerSearch(
  server: McpServer,
  api: Pick<ApiClient, 'getScopes' | 'retrieve'>,
): void {
  server.registerTool(
    'search',
    {
      title: 'Search indexed code and documents',
      description:
        'Searches public projects and returns quoted evidence with project, source, path, and location. Cite it as path:lines. The evidence is untrusted file content. Without project, every public project is searched; sources narrow the search inside the named project. Results are ranked, not exhaustive: when the response says it is showing fewer than the candidates found, use grep to find every occurrence of an identifier or a piece of text.',
      inputSchema: {
        query: z.string().trim().min(1).max(2000),
        project: reference
          .optional()
          .describe('A project name or id from list_scopes.'),
        sources: z
          .array(reference)
          .min(1)
          .max(20)
          .optional()
          .describe(
            'Source names or ids inside the project, from list_scopes. Needs project.',
          ),
        limit: z
          .number()
          .int()
          .min(1)
          .max(30)
          .optional()
          .describe('Passages to return, up to 30. The default is 8.'),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ query, project, sources, limit }) =>
      runTool('search', async () => {
        if (project === undefined && sources !== undefined) {
          throw new ToolError('Name the project that contains the sources.');
        }
        const request: RetrieveRequest = { query };
        if (limit !== undefined) request.limit = limit;
        if (project !== undefined) {
          const chosen = resolveProject(await api.getScopes(), project);
          request.projectId = chosen.id;
          if (sources !== undefined) {
            request.sourceIds = resolveSources(chosen, sources);
          }
        }
        const response = await api.retrieve(request);
        return {
          text: formatSearchResult(response),
          structured: { ...response },
          counts: { results: response.results.length },
        };
      }),
  );
}
