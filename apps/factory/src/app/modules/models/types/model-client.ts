import type { FactoryModelConnection } from '../../../config/factory-config';

export interface ModelMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ModelUsage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export interface ModelCompletion {
  text: string;
  usage: ModelUsage;
  stopReason: string;
}

export interface ModelCompleteOptions {
  model: string;
  temperature?: number;
  maxTokens?: number;
}

/** One wire protocol; the connection says which endpoint and key to use. */
export interface ModelClient {
  complete(
    connection: FactoryModelConnection,
    messages: ModelMessage[],
    options: ModelCompleteOptions,
  ): Promise<ModelCompletion>;
}
