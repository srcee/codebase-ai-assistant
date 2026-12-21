import type { AgentRole } from '../../../database/schema/shared/values';

export class InvalidAgentOutputError extends Error {
  constructor(readonly role: AgentRole) {
    super(`The ${role} agent returned invalid output`);
    this.name = 'InvalidAgentOutputError';
  }
}
