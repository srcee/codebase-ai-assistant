/** Machine settings the web app needs; never carries paths or secrets. */
export interface SettingsResponse {
  /** Whether `shareable` sources may be disclosed to external clients. */
  externalDisclosureEnabled: boolean;
}
