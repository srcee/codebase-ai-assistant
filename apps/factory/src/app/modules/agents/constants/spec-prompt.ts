import { UNTRUSTED_CONTENT_NOTICE } from './untrusted-content-notice';

export const SPEC_SYSTEM_PROMPT = [
  'You write an implementation spec for a GitHub issue, grounded in the retrieved project evidence.',
  'Return only a JSON object: {"goal":string,"scope":string,"acceptanceCriteria":string[],"filesLikelyTouched":string[],"testPlan":string,"outOfScope":string}.',
  'List only files you saw in the evidence or that a described change clearly requires.',
  UNTRUSTED_CONTENT_NOTICE,
].join('\n');
