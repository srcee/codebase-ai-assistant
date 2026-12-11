import type { SettingsResponse } from '@codebase-ai/contracts';
import { useEffect, useState } from 'react';
import { getJson } from '../api/http';

/** True when sharing is on, false when it is off or unknown, and null while loading. A failed read counts as off. */
export function useSharingEnabled(): boolean | null {
  const [enabled, setEnabled] = useState<boolean | null>(null);

  useEffect(() => {
    let cancelled = false;
    getJson<SettingsResponse>('/settings')
      .then(
        (settings) =>
          !cancelled && setEnabled(settings.externalDisclosureEnabled),
      )
      .catch(() => !cancelled && setEnabled(false));
    return () => {
      cancelled = true;
    };
  }, []);

  return enabled;
}
