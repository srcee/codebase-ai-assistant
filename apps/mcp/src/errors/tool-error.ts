/** A failure the agent can act on; its message is written for the model and never holds secrets. */
export class ToolError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ToolError';
  }
}
