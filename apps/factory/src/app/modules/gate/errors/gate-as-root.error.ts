export class GateAsRootError extends Error {
  constructor() {
    super('Checks never run as root');
    this.name = 'GateAsRootError';
  }
}
