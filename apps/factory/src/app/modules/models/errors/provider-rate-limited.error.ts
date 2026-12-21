export class ProviderRateLimitedError extends Error {
  constructor(readonly retryAfterMs: number) {
    super('Model connection rate limited');
    this.name = 'ProviderRateLimitedError';
  }
}
