import type { AgentRole } from '../../../database/schema/shared/values';

/** Bump a role's version whenever its prompt text changes. */
export const PROMPT_VERSIONS: Record<AgentRole, string> = {
  intake: 'intake-v1',
  spec_writer: 'spec-v1',
  builder: 'builder-v1',
  reviewer_code: 'reviewer-code-v1',
  reviewer_security: 'reviewer-security-v1',
  reviewer_ux: 'reviewer-ux-v1',
  reviewer_ui: 'reviewer-ui-v1',
  approver: 'approver-v1',
};
