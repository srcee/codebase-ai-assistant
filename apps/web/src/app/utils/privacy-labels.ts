import type { PrivacyMode } from '@codebase-ai/contracts';

/** The UI says Private and Public; the stored modes are `local` and `shareable`. */
export const privacyLabel = (mode: PrivacyMode): 'Private' | 'Public' =>
  mode === 'shareable' ? 'Public' : 'Private';

export const SHARING_DISABLED_HINT = 'Sharing is disabled on this machine.';
