/** Limits the browser applies before sending files; the server applies its own rules again. */
export interface UploadLimits {
  /** Most files one upload request may carry. */
  maxFilesPerBatch: number;
  /** Largest document of a documentation upload. */
  maxDocumentBytes: number;
  /** Largest file of a code upload. */
  maxCodeFileBytes: number;
}

/** Machine settings the web app needs; never carries paths or secrets. */
export interface SettingsResponse {
  /** Whether `shareable` sources may be disclosed to external clients. */
  externalDisclosureEnabled: boolean;
  uploadLimits: UploadLimits;
}
