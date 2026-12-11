import {
  type LoopbackUrlError,
  validateLoopbackUrl,
} from '@codebase-ai/server-config';
import { PrivacyPolicyError } from '../errors/privacy-policy.error';

/** Returns the parsed URL, or throws without echoing the input. */
export function validateInferenceBaseUrl(raw: string): URL {
  try {
    return validateLoopbackUrl(raw, { name: 'INFERENCE_BASE_URL' });
  } catch (error) {
    throw new PrivacyPolicyError((error as LoopbackUrlError).message);
  }
}
