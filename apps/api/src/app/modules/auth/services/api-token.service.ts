import { createHash, timingSafeEqual } from 'node:crypto';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '@codebase-ai/server-config';
import { loadTokenFile } from '../utils/token-file';

const digest = (value: string): Buffer =>
  createHash('sha256').update(value).digest();

/** Holds the per-install API token; creates its file on first start. */
@Injectable()
export class ApiTokenService implements OnModuleInit {
  private tokenDigest?: Buffer;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  onModuleInit(): void {
    this.tokenDigest = digest(loadTokenFile(this.config.api.tokenFile));
  }

  matches(candidate: string): boolean {
    return (
      this.tokenDigest !== undefined &&
      timingSafeEqual(this.tokenDigest, digest(candidate))
    );
  }
}
