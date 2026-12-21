import { Injectable } from '@nestjs/common';
import { FactoryEgressHttpClient } from '../../../egress/services/factory-egress-http-client.service';
import type { FactoryModelConnection } from '../../../../config/factory-config';
import { ModelRequestError } from '../../errors/model-request.error';
import { ProviderRateLimitedError } from '../../errors/provider-rate-limited.error';
import type {
  ModelClient,
  ModelCompletion,
  ModelMessage,
  ModelCompleteOptions,
} from '../../types/model-client';
import { authHeaders } from '../../utils/auth-headers';
import { parseRetryAfter } from '../../utils/parse-retry-after';

@Injectable()
export class OpenAiChatAdapter implements ModelClient {
  constructor(private readonly egress: FactoryEgressHttpClient) {}

  async complete(
    connection: FactoryModelConnection,
    messages: ModelMessage[],
    options: ModelCompleteOptions,
  ): Promise<ModelCompletion> {
    const response = await this.egress.postModelJson<{
      choices?: Array<{
        message?: { content?: string };
        finish_reason?: string;
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        prompt_tokens_details?: { cached_tokens?: number };
      };
    }>(
      connection.baseUrl,
      '/v1/chat/completions',
      {
        model: options.model,
        ...(options.temperature === undefined
          ? {}
          : { temperature: options.temperature }),
        ...(options.maxTokens === undefined
          ? {}
          : { max_tokens: options.maxTokens }),
        messages,
      },
      authHeaders(connection),
    );
    if (response.status === 429) {
      throw new ProviderRateLimitedError(parseRetryAfter(response.retryAfter));
    }
    const body = response.body;
    if (response.status >= 400 || !body) {
      throw new ModelRequestError(response.status);
    }
    const choice = body.choices?.[0];
    const prompt = body.usage?.prompt_tokens ?? 0;
    // `prompt_tokens` already includes the cached ones, which are priced separately.
    const cached = Math.min(
      body.usage?.prompt_tokens_details?.cached_tokens ?? 0,
      prompt,
    );
    return {
      text: choice?.message?.content ?? '',
      usage: {
        input: prompt - cached,
        output: body.usage?.completion_tokens ?? 0,
        cacheRead: cached,
        cacheWrite: 0,
      },
      stopReason: choice?.finish_reason ?? 'unknown',
    };
  }
}
