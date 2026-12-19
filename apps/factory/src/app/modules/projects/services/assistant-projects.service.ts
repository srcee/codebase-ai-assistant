import { Inject, Injectable, Logger } from '@nestjs/common';
import type { RetrieveScopesResponse } from '@codebase-ai/contracts';
import {
  FACTORY_CONFIG,
  type FactoryConfig,
} from '../../../config/factory-config';
import { FactoryEgressError } from '../../egress/errors/factory-egress.error';
import { FactoryEgressHttpClient } from '../../egress/services/factory-egress-http-client.service';
import { FactoryUnavailableError } from '../errors/factory-unavailable.error';

@Injectable()
export class AssistantProjectsService {
  private readonly logger = new Logger(AssistantProjectsService.name);

  constructor(
    @Inject(FACTORY_CONFIG) private readonly config: FactoryConfig,
    private readonly egress: FactoryEgressHttpClient,
  ) {}

  async publicProjects(): Promise<RetrieveScopesResponse['projects']> {
    if (!this.config.externalDisclosureEnabled) {
      throw new FactoryUnavailableError();
    }
    let response: RetrieveScopesResponse;
    try {
      response = await this.egress.getJson<RetrieveScopesResponse>(
        this.config.assistantApiUrl,
        '/retrieve/scopes',
        { assistantApi: true },
      );
    } catch (error) {
      this.logger.warn(
        `Assistant public scopes unavailable: ${error instanceof FactoryEgressError ? error.reason : 'invalid-response'}`,
      );
      throw new FactoryUnavailableError();
    }
    if (!response || !Array.isArray(response.projects)) {
      throw new FactoryUnavailableError();
    }
    return response.projects;
  }
}
