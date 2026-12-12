import { Factory } from 'fishery';
import type { SettingsResponse } from '@codebase-ai/contracts';

class SettingsResponseFactory extends Factory<SettingsResponse> {
  sharingEnabled() {
    return this.params({ externalDisclosureEnabled: true });
  }
}

export const settingsResponseFactory = SettingsResponseFactory.define(
  (): SettingsResponse => ({
    externalDisclosureEnabled: false,
    uploadLimits: {
      maxFilesPerBatch: 100,
      maxDocumentBytes: 10 * 1024 * 1024,
      maxCodeFileBytes: 1024 * 1024,
    },
  }),
);
