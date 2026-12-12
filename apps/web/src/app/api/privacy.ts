import type {
  ProjectResponse,
  SetPrivacyModeRequest,
} from '@codebase-ai/contracts';
import { sendJson } from './http';

export const setPrivacyMode = (
  projectId: string,
  request: SetPrivacyModeRequest,
): Promise<ProjectResponse> =>
  sendJson('PUT', `/projects/${projectId}/privacy-mode`, request);
