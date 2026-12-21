import type { RuntimeRunInput } from '../../types/agent-runtime';

/** TOML basic strings share JSON's escapes, so JSON.stringify yields a valid TOML string. */
const toml = (value: string): string => JSON.stringify(value);

export const CODEX_KEY_VARIABLE = 'FACTORY_RUNTIME_KEY';

/**
 * A Codex config that names only the role's connection as a custom provider on the chat wire API, and the MCP server.
 * Nothing is read from the user's own Codex home, because `CODEX_HOME` points at the run's private directory.
 */
export function codexConfig(input: RuntimeRunInput): string {
  const { connection } = input;
  const lines = [
    `model = ${toml(input.model)}`,
    'model_provider = "factory"',
    'approval_policy = "never"',
    'sandbox_mode = "danger-full-access"',
    '',
    '[model_providers.factory]',
    'name = "factory"',
    `base_url = ${toml(connection.baseUrl)}`,
    'wire_api = "chat"',
  ];
  if (connection.auth.type === 'bearer') {
    lines.push(`env_key = ${toml(CODEX_KEY_VARIABLE)}`);
  } else if (connection.auth.type === 'x-api-key') {
    lines.push(
      `env_http_headers = { "x-api-key" = ${toml(CODEX_KEY_VARIABLE)} }`,
    );
  }
  if (input.mcp) {
    lines.push(
      '',
      '[mcp_servers.codebase-ai]',
      `command = ${toml(input.mcp.command)}`,
      `args = [${input.mcp.args.map(toml).join(', ')}]`,
      `env = { ${Object.entries(input.mcp.env)
        .map(([name, value]) => `${name} = ${toml(value)}`)
        .join(', ')} }`,
    );
  }
  return `${lines.join('\n')}\n`;
}
