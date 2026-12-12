import type { SettingsResponse, UploadLimits } from '@codebase-ai/contracts';
import { useEffect, useState } from 'react';
import { getJson } from '../api/http';

// Used while the setting loads or cannot be read; the server applies its own limits again.
const FALLBACK_LIMITS: UploadLimits = {
  maxFilesPerBatch: 50,
  maxDocumentBytes: 10 * 1024 * 1024,
  maxCodeFileBytes: 1024 * 1024,
};

export interface Settings {
  /** True when sharing is on, false when it is off or unknown, and null while loading. A failed read counts as off. */
  sharingEnabled: boolean | null;
  uploadLimits: UploadLimits;
}

export function useSettings(): Settings {
  const [settings, setSettings] = useState<Settings>({
    sharingEnabled: null,
    uploadLimits: FALLBACK_LIMITS,
  });

  useEffect(() => {
    let cancelled = false;
    getJson<SettingsResponse>('/settings')
      .then(
        (loaded) =>
          !cancelled &&
          setSettings({
            sharingEnabled: loaded.externalDisclosureEnabled,
            uploadLimits: loaded.uploadLimits,
          }),
      )
      .catch(
        () =>
          !cancelled &&
          setSettings({ sharingEnabled: false, uploadLimits: FALLBACK_LIMITS }),
      );
    return () => {
      cancelled = true;
    };
  }, []);

  return settings;
}
