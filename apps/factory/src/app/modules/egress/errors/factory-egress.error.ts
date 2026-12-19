export class FactoryEgressError extends Error {
  constructor(
    readonly reason:
      | 'blocked'
      | 'network'
      | 'timeout'
      | 'http'
      | 'invalid-response',
    readonly status?: number,
  ) {
    super(`Factory egress failed (${reason})`);
    this.name = 'FactoryEgressError';
  }
}
