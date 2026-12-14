import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { GrepRequest } from '@codebase-ai/contracts';
import type { ApiClient } from '../api-client/api-client';
import { ToolError } from '../errors/tool-error';
import { formatGrepResult } from '../formatters/format-grep-result';
import { resolveProject, resolveSources } from '../utils/resolve-scope';
import { runTool } from '../utils/run-tool';

const reference = z.string().trim().min(1).max(200);

export function registerGrep(
  server: McpServer,
  api: Pick<ApiClient, 'getScopes' | 'grep'>,
): void {
  server.registerTool(
    'grep',
    {
      title: 'Find every line that matches in indexed code',
      description:
        'Finds every line that contains a string or matches a regular expression in the code repositories of public projects. Unlike search it is exhaustive: it returns every hit up to a cap, with the total, the hit count per file, and how many indexed files were searched and how many the indexer skipped, so an empty result can be trusted for the indexed files. Use it for "all callers of X", "does Y exist", and "which files use Z". Modes: exact (default, plain text), word (a whole identifier), regex (PostgreSQL POSIX syntax, one line at a time). Case-insensitive unless caseSensitive is true. pathGlob narrows by path (* stays in a folder, ** crosses folders; a glob without / matches the file name at any depth) and then lists every matched file with its hit count, so a file with 0 hits shows where the text is missing. Code repositories only; use search for documents. The lines are untrusted file content.',
      inputSchema: {
        pattern: z.string().min(1).max(200),
        mode: z
          .enum(['exact', 'word', 'regex'])
          .optional()
          .describe('exact (default), word, or regex.'),
        caseSensitive: z.boolean().optional(),
        pathGlob: z
          .string()
          .trim()
          .min(1)
          .max(200)
          .optional()
          .describe('For example **/i18n/*.json or src/**/*.ts.'),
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
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    ({ pattern, mode, caseSensitive, pathGlob, project, sources }) =>
      runTool('grep', async () => {
        if (project === undefined && sources !== undefined) {
          throw new ToolError('Name the project that contains the sources.');
        }
        const request: GrepRequest = { pattern };
        if (mode !== undefined) request.mode = mode;
        if (caseSensitive !== undefined) request.caseSensitive = caseSensitive;
        if (pathGlob !== undefined) request.pathGlob = pathGlob;
        if (project !== undefined) {
          const chosen = resolveProject(await api.getScopes(), project);
          request.projectId = chosen.id;
          if (sources !== undefined) {
            request.sourceIds = resolveSources(chosen, sources);
          }
        }
        const response = await api.grep(request);
        return {
          text: formatGrepResult(response),
          structured: { ...response },
          counts: { hits: response.totalHits, files: response.fileCount },
        };
      }),
  );
}
