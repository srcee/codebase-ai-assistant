import {
  type LoopbackUrlError,
  validateLoopbackUrl,
} from '@codebase-ai/server-config';
import { McpConfigError } from '../errors/mcp-config-error';

/** The Docker stack, where nginx adds the API token (decision 0016). */
export const DEFAULT_API_URL = 'http://localhost:28731/api';

export interface McpConfig {
  /** Always ends with a slash, so relative paths are appended to it. */
  apiUrl: URL;
  /** Read for each request, so a rotated token needs no restart. */
  tokenFile: string | undefined;
}

export function loadMcpConfig(env: NodeJS.ProcessEnv): McpConfig {
  let apiUrl: URL;
  try {
    // An empty value falls back to the default, as in the API config.
    apiUrl = validateLoopbackUrl(
      env['CAA_API_URL']?.trim() || DEFAULT_API_URL,
      {
        name: 'CAA_API_URL',
        allowPath: true,
      },
    );
  } catch (error) {
    throw new McpConfigError((error as LoopbackUrlError).message);
  }
  if (!apiUrl.pathname.endsWith('/')) apiUrl.pathname += '/';
  return {
    apiUrl,
    tokenFile: env['CAA_API_TOKEN_FILE']?.trim() || undefined,
  };
}
