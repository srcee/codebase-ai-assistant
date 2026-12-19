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
