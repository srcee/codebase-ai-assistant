/** `local` content never leaves the machine; `shareable` may go to a destination the user enabled. */
export type PrivacyMode = 'local' | 'shareable';

/** Where content may be disclosed to; a closed list, so a new one needs a policy change. */
export type DisclosureDestination = 'external_client';

export interface SetPrivacyModeRequest {
  mode: PrivacyMode;
  /** Must equal the source name when changing to `shareable`. */
  confirmName?: string;
}

export interface SourcePrivacyResponse {
  id: string;
  privacyMode: PrivacyMode;
  /** Null until the mode is changed for the first time. */
  privacyModeChangedAt: string | null;
}
