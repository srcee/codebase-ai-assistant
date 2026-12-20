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

const envSchema = z.object({
  FACTORY_HOST: z.string().default('127.0.0.1'),
  FACTORY_PORT: z.coerce.number().int().min(1).max(65535).default(3100),
  FACTORY_TOKEN_FILE: z.string().min(1).default('.local/factory-token.secret'),
  ASSISTANT_API_TOKEN_FILE: z
    .string()
    .min(1)
    .default('.local/api-token.secret'),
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
});

export interface FactoryGitHubHost {
  id: string;
  label: string;
  webUrl: string;
  apiUrl: string;
  tokenEnv: string;
  token?: string;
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
  externalDisclosureEnabled: boolean;
  httpTimeoutMs: number;
  workDir: string;
  maxConcurrentJobs: number;
  maxConcurrentGates: number;
  schedulerIntervalMs: number;
  gateOutputLimitBytes: number;
  gitTimeoutMs: number;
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
  return {
    host: value.FACTORY_HOST,
    port: value.FACTORY_PORT,
    tokenFile: resolve(value.FACTORY_TOKEN_FILE),
    assistantApiTokenFile: resolve(value.ASSISTANT_API_TOKEN_FILE),
    assistantApiUrl: value.ASSISTANT_API_URL,
    databaseUrl: value.FACTORY_DATABASE_URL,
    githubHosts,
    externalDisclosureEnabled: value.EXTERNAL_DISCLOSURE_ENABLED,
    httpTimeoutMs: value.FACTORY_HTTP_TIMEOUT_MS,
    workDir: resolve(value.FACTORY_WORK_DIR),
    maxConcurrentJobs: value.FACTORY_MAX_CONCURRENT_JOBS,
    maxConcurrentGates: value.FACTORY_MAX_CONCURRENT_GATES,
    schedulerIntervalMs: value.FACTORY_SCHEDULER_INTERVAL_MS,
    gateOutputLimitBytes: value.FACTORY_GATE_OUTPUT_LIMIT_BYTES,
    gitTimeoutMs: value.FACTORY_GIT_TIMEOUT_MS,
  };
}
