import type {
  SetPrivacyModeRequest,
  SourcePrivacyResponse,
} from '@codebase-ai/contracts';
import { sendJson } from './http';

export const setPrivacyMode = (
  sourceId: string,
  request: SetPrivacyModeRequest,
): Promise<SourcePrivacyResponse> =>
  sendJson('PUT', `/sources/${sourceId}/privacy-mode`, request);
