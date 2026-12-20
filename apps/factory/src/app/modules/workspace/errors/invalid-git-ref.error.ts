export class InvalidGitRefError extends Error {
  constructor(readonly kind: 'branch' | 'path') {
    super(`Invalid git ${kind}`);
    this.name = 'InvalidGitRefError';
  }
}
