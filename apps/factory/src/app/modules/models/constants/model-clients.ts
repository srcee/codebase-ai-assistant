import type { FactoryModelProtocol } from '../../../config/factory-config';
import { AnthropicMessagesAdapter } from '../adapters/anthropic-messages/anthropic-messages.adapter';
import { OpenAiChatAdapter } from '../adapters/openai-chat/openai-chat.adapter';
import type { ModelClient } from '../types/model-client';

export const MODEL_CLIENTS = Symbol('MODEL_CLIENTS');

export type ModelClientRegistry = Record<FactoryModelProtocol, ModelClient>;

/** The only place that maps a protocol to its adapter. */
export const modelClientsProvider = {
  provide: MODEL_CLIENTS,
  useFactory: (
    anthropic: AnthropicMessagesAdapter,
    openAi: OpenAiChatAdapter,
  ): ModelClientRegistry => ({
    'anthropic-messages': anthropic,
    'openai-chat': openAi,
  }),
  inject: [AnthropicMessagesAdapter, OpenAiChatAdapter],
};
