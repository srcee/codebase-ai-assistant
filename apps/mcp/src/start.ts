import type { Transport } from '@modelcontextprotocol/sdk/shared/transport.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ApiClient } from './api-client/api-client';
import { loadMcpConfig } from './config/mcp-config';
import { McpConfigError } from './errors/mcp-config-error';
import { createServer } from './server/create-server';
import { logLine } from './utils/log-line';

export interface StartDependencies {
  transport: () => Transport;
  exit: (code: number) => void;
}

const defaults: StartDependencies = {
  transport: () => new StdioServerTransport(),
  exit: (code) => process.exit(code),
};

/** An invalid configuration ends the process with one fixed line on stderr; stdout stays clean for the protocol. */
export async function start(
  env: NodeJS.ProcessEnv,
  { transport, exit }: StartDependencies = defaults,
): Promise<void> {
  let config;
  try {
    config = loadMcpConfig(env);
  } catch (error) {
    if (!(error instanceof McpConfigError)) throw error;
    logLine(`codebase-ai MCP server: invalid configuration. ${error.message}.`);
    exit(1);
    return;
  }
  await createServer(new ApiClient(config)).connect(transport());
  logLine('codebase-ai MCP server: ready on stdio');
}
