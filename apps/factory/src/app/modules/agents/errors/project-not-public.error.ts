export class ProjectNotPublicError extends Error {
  constructor() {
    super('The assistant no longer shares this project');
    this.name = 'ProjectNotPublicError';
  }
}
