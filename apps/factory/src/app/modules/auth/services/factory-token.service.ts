import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { FactoryTokenFileError } from '../errors/factory-token-file.error';

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const digest = (token: string): Buffer =>
  createHash('sha256').update(token).digest();

@Injectable()
export class FactoryTokenService implements OnModuleInit {
  private tokenDigest?: Buffer;

  constructor(@Inject(FACTORY_CONFIG) private readonly config: FactoryConfig) {}

  onModuleInit(): void {
    const token = this.read() ?? this.create();
    if (!TOKEN_PATTERN.test(token))
      throw new FactoryTokenFileError('malformed');
    this.tokenDigest = digest(token);
  }

  matches(candidate: string): boolean {
    return (
      this.tokenDigest !== undefined &&
      timingSafeEqual(this.tokenDigest, digest(candidate))
    );
  }

  private read(): string | undefined {
    try {
      if (
        process.platform !== 'win32' &&
        (statSync(this.config.tokenFile).mode & 0o077) !== 0
      ) {
        throw new FactoryTokenFileError('permissions');
      }
      return readFileSync(this.config.tokenFile, 'utf8').trim();
    } catch (error) {
      if (error instanceof FactoryTokenFileError) throw error;
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
      throw new FactoryTokenFileError('unreadable');
    }
  }

  private create(): string {
    const token = randomBytes(32).toString('base64url');
    try {
      mkdirSync(dirname(this.config.tokenFile), {
        recursive: true,
        mode: 0o700,
      });
      writeFileSync(this.config.tokenFile, `${token}\n`, {
        flag: 'wx',
        mode: 0o600,
      });
      return token;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'EEXIST') {
        const existing = this.read();
        if (existing !== undefined) return existing;
      }
      throw new FactoryTokenFileError('unreadable');
    }
  }
}
