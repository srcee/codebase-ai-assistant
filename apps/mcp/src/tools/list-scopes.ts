import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ApiClient } from '../api-client/api-client';
import { formatScopes } from '../formatters/format-scopes';
import { runTool } from '../utils/run-tool';

export function registerListScopes(
  server: McpServer,
  api: Pick<ApiClient, 'getScopes'>,
): void {
  server.registerTool(
    'list_scopes',
    {
      title: 'List searchable scopes',
      description:
        'Lists the public projects that can be searched and the code repositories and document collections in each. Call it to choose a scope for search.',
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    () =>
      runTool('list_scopes', async () => {
        const scopes = await api.getScopes();
        return {
          text: formatScopes(scopes),
          structured: { ...scopes },
          counts: {
            projects: scopes.projects.length,
            sources: scopes.projects.flatMap((project) => project.sources)
              .length,
          },
        };
      }),
  );
}
