import { readFileSync } from 'node:fs';
import { Inject, Injectable, Logger } from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
  type FactoryGitHubHost,
} from '../../../config/factory-config';
import { FactoryEgressError } from '../errors/factory-egress.error';

@Injectable()
export class FactoryEgressHttpClient {
  private readonly logger = new Logger(FactoryEgressHttpClient.name);

  constructor(@Inject(FACTORY_CONFIG) private readonly config: FactoryConfig) {}

  async postModelJson<T>(
    baseUrl: string,
    path: string,
    body: unknown,
    headers: Record<string, string>,
  ): Promise<{ status: number; body?: T; retryAfter: string | null }> {
    const url = this.resolveModelUrl(baseUrl, path);
    const signal = AbortSignal.timeout(this.config.httpTimeoutMs);
    try {
      const response = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          ...headers,
        },
        body: JSON.stringify(body),
        signal,
      });
      const retryAfter = response.headers.get('retry-after');
      if (!response.ok) {
        await response.body?.cancel();
        return { status: response.status, retryAfter };
      }
      const parsed = (await response.json()) as T;
      return { status: response.status, body: parsed, retryAfter };
    } catch {
      const reason = signal.aborted ? 'timeout' : 'network';
      throw new FactoryEgressError(reason);
    }
  }

  private resolveModelUrl(baseUrl: string, path: string): URL {
    let url: URL;
    try {
      const base = new URL(baseUrl);
      const prefix = base.pathname.replace(/\/+$/, '');
      url = new URL(`${prefix}${path}`, base.origin);
    } catch {
      throw new FactoryEgressError('blocked');
    }
    const allowed = this.config.modelConnections.some(
      (connection) => new URL(connection.baseUrl).origin === url.origin,
    );
    if (!allowed) throw new FactoryEgressError('blocked');
    if (
      url.protocol !== 'https:' &&
      !(
        url.protocol === 'http:' &&
        [
          'localhost',
          '127.0.0.1',
          '::1',
          '[::1]',
          'host.docker.internal',
        ].includes(url.hostname)
      )
    ) {
      throw new FactoryEgressError('blocked');
    }
    return url;
  }

  // The token always comes from the host it is sent to, never from the caller.
  async getGitHubJson<T>(host: FactoryGitHubHost, path: string): Promise<T> {
    const configured = this.config.githubHosts.find(
      (candidate) => candidate.id === host.id,
    );
    if (!configured?.available || !configured.token) {
      throw new FactoryEgressError('blocked');
    }
    return this.getJson<T>(configured.apiUrl, path, configured.token);
  }

  async getAssistantJson<T>(path: string): Promise<T> {
    return this.getJson<T>(
      this.config.assistantApiUrl,
      path,
      this.readAssistantToken(),
    );
  }

  async mutateGitHubJson(
    host: FactoryGitHubHost,
    path: string,
    method: 'POST' | 'DELETE',
    body?: unknown,
  ): Promise<void> {
    const configured = this.config.githubHosts.find(
      (candidate) => candidate.id === host.id,
    );
    if (!configured?.available || !configured.token)
      throw new FactoryEgressError('blocked');
    const url = this.resolve(configured.apiUrl, path);
    const signal = AbortSignal.timeout(this.config.httpTimeoutMs);
    try {
      const response = await fetch(url, {
        method,
        redirect: 'error',
        headers: {
          accept: 'application/vnd.github+json',
          authorization: `Bearer ${configured.token}`,
          ...(body ? { 'content-type': 'application/json' } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal,
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new FactoryEgressError('http', response.status);
      }
      await response.body?.cancel();
    } catch (error) {
      if (error instanceof FactoryEgressError) throw error;
      throw new FactoryEgressError(signal.aborted ? 'timeout' : 'network');
    }
  }

  async postAssistantJson<T>(path: string, body: unknown): Promise<T> {
    return this.sendAssistantJson<T>('POST', path, body);
  }

  async deleteAssistant(path: string): Promise<void> {
    await this.sendAssistantJson<unknown>('DELETE', path);
  }

  /** A GitHub write that returns the created object. */
  async sendGitHubJson<T>(
    host: FactoryGitHubHost,
    path: string,
    method: 'POST' | 'PATCH',
    body: unknown,
  ): Promise<T> {
    const configured = this.availableHost(host);
    return this.sendJson<T>(
      this.resolve(configured.apiUrl, path),
      method,
      body,
      configured.token as string,
    );
  }

  /** GraphQL lives next to the REST root: `/graphql` on github.com and `/api/graphql` on Enterprise. */
  async graphqlGitHub<T>(
    host: FactoryGitHubHost,
    query: string,
    variables: Record<string, unknown>,
  ): Promise<T> {
    const configured = this.availableHost(host);
    const api = new URL(configured.apiUrl);
    const root = api.pathname.replace(/\/+$/, '').replace(/\/v3$/, '');
    const url = new URL(`${root}/graphql`, api.origin);
    if (url.protocol !== 'https:') throw new FactoryEgressError('blocked');
    const response = await this.sendJson<{ data?: T; errors?: unknown[] }>(
      url,
      'POST',
      { query, variables },
      configured.token as string,
    );
    if (!response.data || response.errors?.length) {
      throw new FactoryEgressError('http', 502);
    }
    return response.data;
  }

  private availableHost(host: FactoryGitHubHost): FactoryGitHubHost {
    const configured = this.config.githubHosts.find(
      (candidate) => candidate.id === host.id,
    );
    if (!configured?.available || !configured.token) {
      throw new FactoryEgressError('blocked');
    }
    return configured;
  }

  private async sendAssistantJson<T>(
    method: 'POST' | 'DELETE',
    path: string,
    body?: unknown,
  ): Promise<T> {
    const api = new URL(this.config.assistantApiUrl);
    const url = new URL(path.replace(/^\/+/, ''), `${api.origin}/`);
    if (url.origin !== api.origin) throw new FactoryEgressError('blocked');
    const signal = AbortSignal.timeout(this.config.httpTimeoutMs);
    try {
      const response = await fetch(url, {
        method,
        redirect: 'error',
        headers: {
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
          authorization: `Bearer ${this.readAssistantToken()}`,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        signal,
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new FactoryEgressError('http', response.status);
      }
      if (response.status === 204) return undefined as T;
      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof FactoryEgressError) throw error;
      throw new FactoryEgressError(signal.aborted ? 'timeout' : 'network');
    }
  }

  private async sendJson<T>(
    url: URL,
    method: string,
    body: unknown,
    token: string,
  ): Promise<T> {
    const signal = AbortSignal.timeout(this.config.httpTimeoutMs);
    try {
      const response = await fetch(url, {
        method,
        redirect: 'error',
        headers: {
          accept: 'application/vnd.github+json',
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
        signal,
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new FactoryEgressError('http', response.status);
      }
      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof FactoryEgressError) throw error;
      throw new FactoryEgressError(signal.aborted ? 'timeout' : 'network');
    }
  }

  private async getJson<T>(
    origin: string,
    path: string,
    token: string | undefined,
  ): Promise<T> {
    const url = this.resolve(origin, path);
    const signal = AbortSignal.timeout(this.config.httpTimeoutMs);
    const started = Date.now();
    try {
      const response = await fetch(url, {
        method: 'GET',
        redirect: 'error',
        headers: {
          accept: 'application/vnd.github+json, application/json',
          ...(token ? { authorization: `Bearer ${token}` } : {}),
        },
        signal,
      });
      this.logger.debug(
        `GET ${url.pathname} -> ${response.status} in ${Date.now() - started}ms`,
      );
      if (!response.ok) {
        await response.body?.cancel();
        throw new FactoryEgressError('http', response.status);
      }
      return (await response.json()) as T;
    } catch (error) {
      if (error instanceof FactoryEgressError) throw error;
      const reason = signal.aborted ? 'timeout' : 'network';
      this.logger.warn(`Request failed: ${reason}`);
      throw new FactoryEgressError(reason);
    }
  }

  private resolve(origin: string, path: string): URL {
    let url: URL;
    try {
      const base = new URL(origin);
      const prefix = base.pathname.replace(/\/+$/, '');
      url = new URL(`${prefix}${path}`, base.origin);
    } catch {
      throw new FactoryEgressError('blocked');
    }
    const isHost = this.config.githubHosts.some(
      (host) => new URL(host.apiUrl).origin === url.origin,
    );
    const api = new URL(this.config.assistantApiUrl);
    if (
      url.protocol !== 'https:' &&
      !(url.protocol === 'http:' && url.origin === api.origin)
    ) {
      throw new FactoryEgressError('blocked');
    }
    if (
      !path.startsWith('/') ||
      (url.origin !== api.origin && !isHost) ||
      (url.origin === api.origin && url.hostname !== api.hostname)
    ) {
      throw new FactoryEgressError('blocked');
    }
    return url;
  }

  private readAssistantToken(): string {
    try {
      const token = readFileSync(
        this.config.assistantApiTokenFile,
        'utf8',
      ).trim();
      if (!token) throw new Error('empty');
      return token;
    } catch {
      throw new FactoryEgressError('network');
    }
  }
}
