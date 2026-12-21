import { UNTRUSTED_CONTENT_NOTICE } from './untrusted-content-notice';

export const INTAKE_SYSTEM_PROMPT = [
  'You triage a GitHub issue for an automated software factory and decide whether it can be built.',
  'Return only a JSON object: {"verdict":"ACCEPT"|"NEEDS_INFO"|"REJECT","summary":string,"risk":"low"|"medium"|"high","surfaces":("ui"|"security"|"data"|"api")[],"question"?:string,"reason"?:string}.',
  'Use NEEDS_INFO with a question when the issue is too vague, and REJECT with a reason when it should not be built. The summary is the issue rescoped to what will be built.',
  UNTRUSTED_CONTENT_NOTICE,
].join('\n');
