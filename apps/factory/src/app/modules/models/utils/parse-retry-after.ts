export const DEFAULT_RETRY_AFTER_MS = 30_000;
const MAX_RETRY_AFTER_MS = 3_600_000;

/** Reads a `Retry-After` header given as seconds or as an HTTP date. */
export function parseRetryAfter(
  header: string | null,
  now: number = Date.now(),
): number {
  if (!header) return DEFAULT_RETRY_AFTER_MS;
  const value = header.trim();
  const milliseconds = /^\d+$/.test(value)
    ? Number(value) * 1000
    : Date.parse(value) - now;
  if (!Number.isFinite(milliseconds) || milliseconds < 0) {
    return DEFAULT_RETRY_AFTER_MS;
  }
  return Math.min(milliseconds, MAX_RETRY_AFTER_MS);
}
