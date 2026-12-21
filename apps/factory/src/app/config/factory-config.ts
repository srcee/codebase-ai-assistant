import { resolve } from 'node:path';
import { z } from 'zod';

const loopbackHosts = new Set(['127.0.0.1', 'localhost', '[::1]']);
const databaseHosts = new Set([...loopbackHosts, 'db']);

function hasCleanHttpsOrigin(value: string): boolean {
  const url = new URL(value);
  return (
    url.protocol === 'https:' &&
    !url.username &&
    !url.password &&
    !url.search &&
    !url.hash
  );
}

const hostSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,64}$/),
    label: z.string().min(1).max(100),
    webUrl: z.url(),
    apiUrl: z.url(),
    tokenEnv: z.string().regex(/^[A-Z][A-Z0-9_]{0,127}$/),
    allowedConnections: z
      .array(z.string().regex(/^[a-z0-9-]{1,64}$/))
      .max(100)
      .optional(),
  })
  .superRefine((host, context) => {
    for (const key of ['webUrl', 'apiUrl'] as const) {
      if (!hasCleanHttpsOrigin(host[key])) {
        context.addIssue({
          code: 'custom',
          path: [key],
          message: 'must be a clean HTTPS URL',
        });
      }
    }
  });

const defaultHosts = JSON.stringify([
  {
    id: 'github-com',
    label: 'GitHub.com',
    webUrl: 'https://github.com',
    apiUrl: 'https://api.github.com',
    tokenEnv: 'GITHUB_COM_TOKEN',
  },
  {
    id: 'github-tools-sap',
    label: 'GitHub Enterprise',
    webUrl: 'https://github.tools.sap',
    apiUrl: 'https://github.tools.sap/api/v3',
    tokenEnv: 'GITHUB_TOOLS_SAP_TOKEN',
  },
]);

const modelSchema = z.object({
  id: z.string().regex(/^[a-zA-Z0-9_.:/-]{1,128}$/),
  pricesPerMillion: z.object({
    input: z.number().nonnegative(),
    output: z.number().nonnegative(),
    cacheRead: z.number().nonnegative(),
    cacheWrite: z.number().nonnegative(),
  }),
  estimated: z.boolean(),
});

const connectionSchema = z
  .object({
    id: z.string().regex(/^[a-z0-9-]{1,64}$/),
    label: z.string().min(1).max(100),
    protocol: z.enum(['anthropic-messages', 'openai-chat']),
    baseUrl: z.url(),
    auth: z.discriminatedUnion('type', [
      z.object({ type: z.literal('none') }),
      z.object({
        type: z.enum(['bearer', 'x-api-key']),
        keyEnv: z.string().regex(/^[A-Z][A-Z0-9_]{0,127}$/),
      }),
    ]),
    maxConcurrent: z.number().int().min(1).max(64),
    models: z.array(modelSchema).min(1).max(100),
  })
  .superRefine((connection, context) => {
    const url = new URL(connection.baseUrl);
    const loopback = new Set([
      'localhost',
      '127.0.0.1',
      '::1',
      '[::1]',
      'host.docker.internal',
    ]);
    if (
      url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && loopback.has(url.hostname))
    ) {
      context.addIssue({
        code: 'custom',
        path: ['baseUrl'],
        message: 'must be HTTPS or use an allowed loopback host',
      });
    }
    if (url.username || url.password || url.search || url.hash) {
      context.addIssue({
        code: 'custom',
        path: ['baseUrl'],
        message: 'must be a clean origin',
      });
    }
  });

const envSchema = z.object({
  FACTORY_HOST: z.string().default('127.0.0.1'),
  FACTORY_PORT: z.coerce.number().int().min(1).max(65535).default(3100),
  FACTORY_TOKEN_FILE: z.string().min(1).default('.local/factory-token.secret'),
  ASSISTANT_API_TOKEN_FILE: z
    .string()
    .min(1)
    .default('.local/factory-api-token.secret'),
  ASSISTANT_API_URL: z
    .url()
    .default('http://127.0.0.1:3000')
    .refine(
      (value) => {
        const url = new URL(value);
        return (
          url.protocol === 'http:' &&
          loopbackHosts.has(url.hostname) &&
          !url.username &&
          !url.password &&
          !url.search &&
          !url.hash
        );
      },
      { message: 'must use a clean loopback HTTP URL' },
    ),
  FACTORY_DATABASE_URL: z
    .url()
    .refine(
      (value) => {
        const url = new URL(value);
        return (
          ['postgres:', 'postgresql:'].includes(url.protocol) &&
          url.username === 'factory' &&
          databaseHosts.has(url.hostname) &&
          url.pathname === '/factory' &&
          !url.hash
        );
      },
      { message: 'must point to the factory database as the factory role' },
    )
    .optional(),
  FACTORY_GITHUB_HOSTS: z
    .string()
    .default(defaultHosts)
    .transform((value, ctx) => {
      let json: unknown;
      try {
        json = JSON.parse(value);
      } catch {
        ctx.addIssue({
          code: 'custom',
          message: 'must be valid JSON',
        });
        return [];
      }
      const parsed = z.array(hostSchema).min(1).max(20).safeParse(json);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          ctx.addIssue({
            code: 'custom',
            path: issue.path,
            message: issue.message,
          });
        }
        return [];
      }
      if (
        new Set(parsed.data.map((host) => host.id)).size !== parsed.data.length
      ) {
        ctx.addIssue({ code: 'custom', message: 'host ids must be unique' });
      }
      return parsed.data;
    }),
  FACTORY_MODEL_CONNECTIONS: z
    .string()
    .default('[]')
    .transform((value, ctx) => {
      let json: unknown;
      try {
        json = JSON.parse(value);
      } catch {
        ctx.addIssue({ code: 'custom', message: 'must be valid JSON' });
        return [];
      }
      const parsed = z.array(connectionSchema).max(50).safeParse(json);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          ctx.addIssue({
            code: 'custom',
            path: issue.path,
            message: issue.message,
          });
        }
        return [];
      }
      if (
        new Set(parsed.data.map((connection) => connection.id)).size !==
        parsed.data.length
      ) {
        ctx.addIssue({
          code: 'custom',
          message: 'connection ids must be unique',
        });
      }
      return parsed.data;
    }),
  EXTERNAL_DISCLOSURE_ENABLED: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
  FACTORY_HTTP_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(120000)
    .default(15000),
  FACTORY_WORK_DIR: z.string().min(1).default('.local/factory-work'),
  FACTORY_MAX_CONCURRENT_JOBS: z.coerce
    .number()
    .int()
    .min(1)
    .max(32)
    .default(2),
  FACTORY_MAX_CONCURRENT_GATES: z.coerce
    .number()
    .int()
    .min(1)
    .max(16)
    .default(1),
  FACTORY_SCHEDULER_INTERVAL_MS: z.coerce
    .number()
    .int()
    .min(100)
    .max(600000)
    .default(5000),
  FACTORY_GATE_OUTPUT_LIMIT_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(5242880)
    .default(262144),
  FACTORY_GIT_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(3600000)
    .default(600000),
  FACTORY_RUNNER: z.enum(['container', 'host']).default('container'),
  FACTORY_RUNNER_SOCKET: z.string().min(1).default('/run/runner/runner.sock'),
  FACTORY_MCP_ENTRY: z.string().min(1).optional(),
  FACTORY_RUNTIME_OUTPUT_LIMIT_BYTES: z.coerce
    .number()
    .int()
    .min(65536)
    .max(33554432)
    .default(8388608),
  FACTORY_GIT_AUTHOR_NAME: z
    .string()
    .min(1)
    .max(100)
    .default('Codebase AI Factory'),
  FACTORY_GIT_AUTHOR_EMAIL: z.email().default('factory@localhost'),
  FACTORY_WEB_URL: z.url().optional(),
});

export interface FactoryGitHubHost {
  id: string;
  label: string;
  webUrl: string;
  apiUrl: string;
  tokenEnv: string;
  allowedConnections?: string[];
  token?: string;
  available: boolean;
}

export type FactoryModelProtocol = 'anthropic-messages' | 'openai-chat';

export interface FactoryModel {
  id: string;
  pricesPerMillion: {
    input: number;
    output: number;
    cacheRead: number;
    cacheWrite: number;
  };
  estimated: boolean;
}

export interface FactoryModelConnection {
  id: string;
  label: string;
  protocol: FactoryModelProtocol;
  baseUrl: string;
  auth:
    | { type: 'none' }
    | { type: 'bearer'; keyEnv: string }
    | { type: 'x-api-key'; keyEnv: string };
  maxConcurrent: number;
  models: FactoryModel[];
  key?: string;
  available: boolean;
}

export interface FactoryConfig {
  host: string;
  port: number;
  tokenFile: string;
  assistantApiTokenFile: string;
  assistantApiUrl: string;
  databaseUrl?: string;
  githubHosts: FactoryGitHubHost[];
  modelConnections: FactoryModelConnection[];
  externalDisclosureEnabled: boolean;
  httpTimeoutMs: number;
  workDir: string;
  maxConcurrentJobs: number;
  maxConcurrentGates: number;
  schedulerIntervalMs: number;
  gateOutputLimitBytes: number;
  gitTimeoutMs: number;
  /** `host` runs repository code as the factory's own user; `container` sends it to the runner. */
  runnerMode: 'container' | 'host';
  runnerSocketPath: string;
  /** The MCP server file a coding agent starts, as seen from where it runs. */
  mcpEntry: string;
  runtimeOutputLimitBytes: number;
  gitAuthorName: string;
  gitAuthorEmail: string;
  /** Where the web app is served, for the link in a pull request. */
  webUrl?: string;
}

export const FACTORY_CONFIG = 'FACTORY_CONFIG';

export class FactoryConfigError extends Error {
  constructor(readonly issues: string[]) {
    super(`Invalid factory configuration: ${issues.join('; ')}`);
    this.name = 'FactoryConfigError';
  }
}

export function loadFactoryConfig(
  env: NodeJS.ProcessEnv = process.env,
): FactoryConfig {
  const defined = Object.fromEntries(
    Object.entries(env).filter(
      ([, value]) => value !== undefined && value !== '',
    ),
  );
  const result = envSchema.safeParse(defined);
  if (!result.success) {
    throw new FactoryConfigError(
      result.error.issues.map(
        (issue) => `${issue.path.join('.') || 'config'}: ${issue.message}`,
      ),
    );
  }
  const value = result.data;
  if (!loopbackHosts.has(value.FACTORY_HOST)) {
    throw new FactoryConfigError(['FACTORY_HOST: must be a loopback address']);
  }
  const githubHosts = value.FACTORY_GITHUB_HOSTS.map((host) => {
    const token = env[host.tokenEnv];
    return {
      ...host,
      token,
      available:
        typeof token === 'string' && token.length > 0 && token !== 'change-me',
    };
  });
  const modelConnections = value.FACTORY_MODEL_CONNECTIONS.map((connection) => {
    if (connection.auth.type === 'none') {
      return { ...connection, available: true };
    }
    const key = env[connection.auth.keyEnv];
    return {
      ...connection,
      key,
      available:
        typeof key === 'string' && key.length > 0 && key !== 'change-me',
    };
  });
  return {
    host: value.FACTORY_HOST,
    port: value.FACTORY_PORT,
    tokenFile: resolve(value.FACTORY_TOKEN_FILE),
    assistantApiTokenFile: resolve(value.ASSISTANT_API_TOKEN_FILE),
    assistantApiUrl: value.ASSISTANT_API_URL,
    databaseUrl: value.FACTORY_DATABASE_URL,
    githubHosts,
    modelConnections,
    externalDisclosureEnabled: value.EXTERNAL_DISCLOSURE_ENABLED,
    httpTimeoutMs: value.FACTORY_HTTP_TIMEOUT_MS,
    workDir: resolve(value.FACTORY_WORK_DIR),
    maxConcurrentJobs: value.FACTORY_MAX_CONCURRENT_JOBS,
    maxConcurrentGates: value.FACTORY_MAX_CONCURRENT_GATES,
    schedulerIntervalMs: value.FACTORY_SCHEDULER_INTERVAL_MS,
    gateOutputLimitBytes: value.FACTORY_GATE_OUTPUT_LIMIT_BYTES,
    gitTimeoutMs: value.FACTORY_GIT_TIMEOUT_MS,
    runnerMode: value.FACTORY_RUNNER,
    runnerSocketPath: value.FACTORY_RUNNER_SOCKET,
    mcpEntry:
      value.FACTORY_MCP_ENTRY ??
      (value.FACTORY_RUNNER === 'host'
        ? resolve('dist/apps/mcp/main.js')
        : '/opt/mcp/main.js'),
    runtimeOutputLimitBytes: value.FACTORY_RUNTIME_OUTPUT_LIMIT_BYTES,
    gitAuthorName: value.FACTORY_GIT_AUTHOR_NAME,
    gitAuthorEmail: value.FACTORY_GIT_AUTHOR_EMAIL,
    webUrl: value.FACTORY_WEB_URL,
  };
}
