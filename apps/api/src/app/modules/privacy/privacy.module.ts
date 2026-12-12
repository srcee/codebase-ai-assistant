import { Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '@codebase-ai/server-config';
import { DatabaseModule } from '@codebase-ai/server-database';
import { INFERENCE_PROVIDERS } from './constants/inference-providers';
import { ProjectPrivacyController } from './controllers/project-privacy.controller';
import { DisclosurePolicyService } from './services/disclosure-policy.service';
import { EgressHttpClient } from './services/egress-http-client.service';
import { ProjectPrivacyService } from './services/project-privacy.service';
import { INFERENCE_ENDPOINT } from './types/inference-endpoint';

@Module({
  imports: [DatabaseModule],
  controllers: [ProjectPrivacyController],
  providers: [
    {
      provide: INFERENCE_ENDPOINT,
      inject: [APP_CONFIG],
      // A rejected URL fails module initialization, so the API never starts.
      useFactory: (config: AppConfig) =>
        INFERENCE_PROVIDERS[config.inference.provider](
          config.inference.baseUrl,
        ),
    },
    EgressHttpClient,
    DisclosurePolicyService,
    ProjectPrivacyService,
  ],
  exports: [EgressHttpClient, DisclosurePolicyService],
})
export class PrivacyModule {}
