export class ProviderUnavailableError extends Error {
  constructor() {
    super('Model connection unavailable');
    this.name = 'ProviderUnavailableError';
  }
}
