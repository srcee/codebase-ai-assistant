import type {
  DisclosureDestination,
  PrivacyMode,
} from '@codebase-ai/contracts';

/** The only destinations and the source modes each accepts; a new destination fails to compile until listed here. */
export const DISCLOSURE_DESTINATIONS: Record<
  DisclosureDestination,
  readonly PrivacyMode[]
> = {
  external_client: ['shareable'],
};
