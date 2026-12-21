import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { FactoryEgressModule } from '../egress/egress.module';
import { AnthropicMessagesAdapter } from './adapters/anthropic-messages/anthropic-messages.adapter';
import { OpenAiChatAdapter } from './adapters/openai-chat/openai-chat.adapter';
import { modelClientsProvider } from './constants/model-clients';
import { ModelsService } from './services/models.service';

@Module({
  imports: [DatabaseModule, FactoryEgressModule],
  providers: [
    AnthropicMessagesAdapter,
    OpenAiChatAdapter,
    modelClientsProvider,
    ModelsService,
  ],
  exports: [ModelsService],
})
export class ModelsModule {}
