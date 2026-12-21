import { Injectable, Logger } from '@nestjs/common';
import type {
  RetrievalTokenRequest,
  RetrievalTokenResponse,
} from '@codebase-ai/contracts';
import { FactoryEgressError } from '../../egress/errors/factory-egress.error';
import { FactoryEgressHttpClient } from '../../egress/services/factory-egress-http-client.service';
import { ProjectNotPublicError } from '../errors/project-not-public.error';

export interface MintedRetrievalToken {
  id: string;
  token: string;
}

/** Asks the API for a token that lets a coding agent read one shared project, and takes it back when the run ends. */
@Injectable()
export class RetrievalTokensService {
  private readonly logger = new Logger(RetrievalTokensService.name);
  private readonly outstanding = new Map<string, Set<string>>();

  constructor(private readonly egress: FactoryEgressHttpClient) {}

  /** Null when the API cannot be asked, so the run goes on without search; a project that is no longer shared stops the job. */
  async mint(
    jobId: string,
    projectId: string,
    ttlSeconds: number,
  ): Promise<MintedRetrievalToken | null> {
    const request: RetrievalTokenRequest = { projectId, ttlSeconds };
    try {
      const response =
        await this.egress.postAssistantJson<RetrievalTokenResponse>(
          '/retrieve/tokens',
          request,
        );
      const ids = this.outstanding.get(jobId) ?? new Set<string>();
      ids.add(response.id);
      this.outstanding.set(jobId, ids);
      return { id: response.id, token: response.token };
    } catch (error) {
      if (error instanceof FactoryEgressError && error.status === 403) {
        throw new ProjectNotPublicError();
      }
      this.logger.warn(
        `Retrieval token unavailable job=${jobId} reason=${error instanceof Error ? error.name : 'error'}`,
      );
      return null;
    }
  }

  async revoke(jobId: string, tokenId: string): Promise<void> {
    try {
      await this.egress.deleteAssistant(`/retrieve/tokens/${tokenId}`);
    } catch {
      // A token the API no longer knows, or an API that is down, is already unusable or expires on its own.
    }
    this.outstanding.get(jobId)?.delete(tokenId);
  }

  /** Revokes whatever a job still holds, for example after a restart of the run. */
  async revokeAll(jobId: string): Promise<void> {
    for (const id of [...(this.outstanding.get(jobId) ?? [])]) {
      await this.revoke(jobId, id);
    }
    this.outstanding.delete(jobId);
  }
}
