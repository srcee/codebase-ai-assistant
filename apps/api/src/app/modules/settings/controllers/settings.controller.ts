import { Controller, Get, Inject } from '@nestjs/common';
import type { SettingsResponse } from '@codebase-ai/contracts';
import { APP_CONFIG, type AppConfig } from '@codebase-ai/server-config';

@Controller('settings')
export class SettingsController {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  @Get()
  get(): SettingsResponse {
    return {
      externalDisclosureEnabled: this.config.privacy.externalDisclosureEnabled,
    };
  }
}
