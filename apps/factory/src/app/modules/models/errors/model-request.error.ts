export class ModelRequestError extends Error {
  constructor(readonly status: number) {
    super(`Model request failed with status ${status}`);
    this.name = 'ModelRequestError';
  }
}
