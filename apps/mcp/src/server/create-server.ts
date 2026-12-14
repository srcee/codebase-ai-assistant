import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ApiClient } from '../api-client/api-client';
import { registerGrep } from '../tools/grep';
import { registerListScopes } from '../tools/list-scopes';
import { registerSearch } from '../tools/search';

/** Read-only retrieval tools; nothing here writes, executes, or reaches the network on its own. */
export function createServer(
  api: Pick<ApiClient, 'getScopes' | 'retrieve' | 'grep'>,
): McpServer {
  const server = new McpServer({ name: 'codebase-ai', version: '0.1.0' });
  registerListScopes(server, api);
  registerSearch(server, api);
  registerGrep(server, api);
  return server;
}
