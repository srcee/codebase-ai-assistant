export class InvalidAgentOutputError extends Error {
  constructor(readonly role: 'intake' | 'spec_writer') {
    super(`The ${role} agent returned invalid output`);
    this.name = 'InvalidAgentOutputError';
  }
}
