export interface DisclosableSources {
  /** Requested sources that may be disclosed; use these as the SQL scope. */
  sourceIds: string[];
  /** Requested sources left out: private, unknown, or all of them while disclosure is off. */
  excludedCount: number;
}
