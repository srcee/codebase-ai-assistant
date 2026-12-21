export class RunnerUnavailableError extends Error {
  constructor() {
    super('The runner is not reachable');
    this.name = 'RunnerUnavailableError';
  }
}
