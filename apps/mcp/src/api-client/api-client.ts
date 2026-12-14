import { readFile } from 'node:fs/promises';
import type {
  GrepRequest,
  GrepResponse,
  RetrieveRequest,
  RetrieveResponse,
  RetrieveScopesResponse,
} from '@codebase-ai/contracts';
import type { McpConfig } from '../config/mcp-config';
import { ToolError } from '../errors/tool-error';
import { readBadRequestMessage } from '../utils/read-bad-request-message';

export const REQUEST_TIMEOUT_MS = 30_000;

// What the API's token generator can produce; anything else could break the header.
const TOKEN_PATTERN = /^[A-Za-z0-9_\-.~+/=]{1,512}$/;

const STATUS_MESSAGES: Record<number, string> = {
  401: 'The API rejected the token. Set CAA_API_TOKEN_FILE to the API token file, or use the Docker stack, which adds the token itself.',
  403: 'The API refused the request: the named project or source is not public, or the request was rejected. Make the project public in the web UI.',
  404: 'Sharing is disabled. Set EXTERNAL_DISCLOSURE_ENABLED=true, make a project public, and use list_scopes to see what can be searched.',
  503: 'The API is not ready: the database or the local inference runtime is unavailable. Start them and check GET /health.',
};

/** The only module that opens a connection; it reaches the configured loopback API and nothing else. */
export class ApiClient {
  constructor(
    private readonly config: McpConfig,
    private readonly timeoutMs: number = REQUEST_TIMEOUT_MS,
  ) {}

  getScopes(): Promise<RetrieveScopesResponse> {
    return this.request('GET', 'retrieve/scopes');
  }

  retrieve(request: RetrieveRequest): Promise<RetrieveResponse> {
    return this.request('POST', 'retrieve', request);
  }

  grep(request: GrepRequest): Promise<GrepResponse> {
    return this.request('POST', 'retrieve/grep', request);
  }

  private async request<T>(
    method: 'GET' | 'POST',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/json' };
    const token = await this.readToken();
    if (token !== undefined) headers['Authorization'] = `Bearer ${token}`;
    if (body !== undefined) headers['Content-Type'] = 'application/json';

    let response: Response;
    try {
      response = await fetch(new URL(path, this.config.apiUrl), {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        // A redirect could carry the token to another host.
        redirect: 'error',
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      throw new ToolError(
        (error as Error).name === 'TimeoutError'
          ? 'The API did not answer in time.'
          : `Cannot reach the API at ${this.config.apiUrl.origin}. Start it with npm start (or npm run start:api) and check CAA_API_URL.`,
      );
    }
    if (!response.ok) {
      // A 400 explains what to fix; the API writes those messages without request values.
      const reason =
        response.status === 400
          ? await readBadRequestMessage(response)
          : undefined;
      throw new ToolError(
        reason ??
          STATUS_MESSAGES[response.status] ??
          `The API answered with status ${response.status}.`,
      );
    }
    try {
      return (await response.json()) as T;
    } catch {
      throw new ToolError('The API answered with an unexpected response.');
    }
  }

  private async readToken(): Promise<string | undefined> {
    const { tokenFile } = this.config;
    if (tokenFile === undefined) return undefined;
    let text: string;
    try {
      text = await readFile(tokenFile, 'utf8');
    } catch {
      throw new ToolError(
        'The API token file cannot be read. Start the API once so it creates the file, and check CAA_API_TOKEN_FILE.',
      );
    }
    const token = text.trim();
    if (!TOKEN_PATTERN.test(token)) {
      throw new ToolError('The API token file is empty or not a valid token.');
    }
    return token;
  }
}
