export class RunnerAsRootError extends Error {
  constructor() {
    super('Repository code never runs as root');
    this.name = 'RunnerAsRootError';
  }
}
