import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { RetrievalTokenLimitError } from '../errors/retrieval-token-limit.error';

const MAX_ACTIVE_TOKENS = 200;

export interface RetrievalGrant {
  tokenId: string;
  projectId: string;
  expiresAt: Date;
}

export interface IssuedRetrievalToken {
  id: string;
  token: string;
  expiresAt: Date;
}

const hash = (token: string): string =>
  createHash('sha256').update(token).digest('hex');

/** Short-lived tokens for one project's retrieval routes; kept in memory as hashes, so an API restart revokes them all. */
@Injectable()
export class RetrievalTokenService {
  private readonly grants = new Map<string, RetrievalGrant>();

  issue(
    projectId: string,
    ttlSeconds: number,
    now: Date = new Date(),
  ): IssuedRetrievalToken {
    this.prune(now);
    if (this.grants.size >= MAX_ACTIVE_TOKENS) {
      throw new RetrievalTokenLimitError();
    }
    const token = `caa_rt_${randomBytes(32).toString('base64url')}`;
    const grant: RetrievalGrant = {
      tokenId: randomUUID(),
      projectId,
      expiresAt: new Date(now.getTime() + ttlSeconds * 1000),
    };
    this.grants.set(hash(token), grant);
    return { id: grant.tokenId, token, expiresAt: grant.expiresAt };
  }

  /** The grant behind a token that is known and not expired. */
  verify(
    candidate: string,
    now: Date = new Date(),
  ): RetrievalGrant | undefined {
    const key = hash(candidate);
    const grant = this.grants.get(key);
    if (!grant) return undefined;
    if (grant.expiresAt <= now) {
      this.grants.delete(key);
      return undefined;
    }
    return grant;
  }

  revoke(tokenId: string): boolean {
    for (const [key, grant] of this.grants) {
      if (grant.tokenId === tokenId) return this.grants.delete(key);
    }
    return false;
  }

  private prune(now: Date): void {
    for (const [key, grant] of this.grants) {
      if (grant.expiresAt <= now) this.grants.delete(key);
    }
  }
}
