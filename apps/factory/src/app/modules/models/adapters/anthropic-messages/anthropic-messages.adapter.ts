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

const ANTHROPIC_VERSION = '2023-06-01';

@Injectable()
export class AnthropicMessagesAdapter implements ModelClient {
  constructor(private readonly egress: FactoryEgressHttpClient) {}

  async complete(
    connection: FactoryModelConnection,
    messages: ModelMessage[],
    options: ModelCompleteOptions,
  ): Promise<ModelCompletion> {
    const system = messages
      .filter((message) => message.role === 'system')
      .map((message) => message.content)
      .join('\n\n');
    const response = await this.egress.postModelJson<{
      content?: Array<{ type?: string; text?: string }>;
      usage?: {
        input_tokens?: number;
        output_tokens?: number;
        cache_read_input_tokens?: number;
        cache_creation_input_tokens?: number;
      };
      stop_reason?: string;
    }>(
      connection.baseUrl,
      '/v1/messages',
      {
        model: options.model,
        max_tokens: options.maxTokens ?? 4096,
        ...(options.temperature === undefined
          ? {}
          : { temperature: options.temperature }),
        ...(system ? { system } : {}),
        messages: messages
          .filter((message) => message.role !== 'system')
          .map((message) => ({
            role: message.role,
            content: message.content,
          })),
      },
      {
        'anthropic-version': ANTHROPIC_VERSION,
        ...authHeaders(connection),
      },
    );
    if (response.status === 429) {
      throw new ProviderRateLimitedError(parseRetryAfter(response.retryAfter));
    }
    const body = response.body;
    if (response.status >= 400 || !body) {
      throw new ModelRequestError(response.status);
    }
    return {
      text: (body.content ?? [])
        .filter((item) => item.type === 'text')
        .map((item) => item.text ?? '')
        .join(''),
      usage: {
        input: body.usage?.input_tokens ?? 0,
        output: body.usage?.output_tokens ?? 0,
        cacheRead: body.usage?.cache_read_input_tokens ?? 0,
        cacheWrite: body.usage?.cache_creation_input_tokens ?? 0,
      },
      stopReason: body.stop_reason ?? 'unknown',
    };
  }
}
