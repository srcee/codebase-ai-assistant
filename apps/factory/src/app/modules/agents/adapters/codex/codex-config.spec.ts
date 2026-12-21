import { modelConnectionFactory } from '../../../../../testing/factories/model-connection.factory';
import type { RuntimeRunInput } from '../../types/agent-runtime';
import { codexConfig } from './codex-config';

const input = (overrides: Partial<RuntimeRunInput> = {}): RuntimeRunInput => ({
  worktreePath: '/work/p/worktrees/job-1',
  homeDir: '/work/runtime-homes/h',
  instructions: 'x',
  connection: modelConnectionFactory.build({
    baseUrl: 'http://host.docker.internal:6655/openai',
    auth: { type: 'bearer', keyEnv: 'KEY' },
  }),
  model: 'gpt-x',
  limits: {
    timeoutMs: 1000,
    maxTurns: 10,
    outputLimitBytes: 1024,
    budgetUsd: null,
  },
  mcp: null,
  ...overrides,
});

describe('codexConfig', () => {
  it('names the role connection as the only provider on the chat wire API', () => {
    const config = codexConfig(input());

    expect(config).toContain('model = "gpt-x"');
    expect(config).toContain('model_provider = "factory"');
    expect(config).toContain(
      'base_url = "http://host.docker.internal:6655/openai"',
    );
    expect(config).toContain('wire_api = "chat"');
    expect(config).toContain('env_key = "FACTORY_RUNTIME_KEY"');
    expect(config).toContain('sandbox_mode = "danger-full-access"');
    expect(config).not.toContain('mcp_servers');
  });

  it('sends the key as a header for x-api-key connections and omits it for none', () => {
    const header = codexConfig(
      input({
        connection: modelConnectionFactory.build({
          auth: { type: 'x-api-key', keyEnv: 'KEY' },
        }),
      }),
    );
    const none = codexConfig(
      input({
        connection: modelConnectionFactory.build({ auth: { type: 'none' } }),
      }),
    );

    expect(header).toContain(
      'env_http_headers = { "x-api-key" = "FACTORY_RUNTIME_KEY" }',
    );
    expect(none).not.toContain('env_key');
    expect(none).not.toContain('env_http_headers');
  });

  it('adds the MCP server with its environment and escapes special characters', () => {
    const config = codexConfig(
      input({
        mcp: {
          command: 'C:\\Program Files\\nodejs\\node.exe',
          args: ['/opt/mcp/main.js'],
          env: {
            CAA_API_URL: 'http://127.0.0.1:3000',
            CAA_API_TOKEN_FILE: '/h/retrieval-token',
          },
        },
      }),
    );

    expect(config).toContain('[mcp_servers.codebase-ai]');
    expect(config).toContain(
      'command = "C:\\\\Program Files\\\\nodejs\\\\node.exe"',
    );
    expect(config).toContain('args = ["/opt/mcp/main.js"]');
    expect(config).toContain('CAA_API_TOKEN_FILE = "/h/retrieval-token"');
  });

  it('never contains the key itself', () => {
    const connection = modelConnectionFactory.build({
      key: 'super-secret-key-value',
    });

    expect(codexConfig(input({ connection }))).not.toContain('super-secret');
  });
});
