export class FactoryTokenFileError extends Error {
  constructor(readonly reason: 'malformed' | 'permissions' | 'unreadable') {
    super(
      `Factory token file is unusable (${reason}); check FACTORY_TOKEN_FILE`,
    );
    this.name = 'FactoryTokenFileError';
  }
}
