import type { ProjectResponse } from '@codebase-ai/contracts';
import { Stack, Text } from '@mantine/core';
import { SHARING_DISABLED_HINT } from '../utils/privacy-labels';
import { PrivacyBadge } from './privacy-badge';

interface ScopeSummaryProps {
  project: ProjectResponse | undefined;
  /** Null while the setting is loading. */
  sharingEnabled: boolean | null;
}

export function ScopeSummary({ project, sharingEnabled }: ScopeSummaryProps) {
  if (!project) return null;
  return (
    <Stack gap={4}>
      <PrivacyBadge mode={project.privacyMode} />
      {project.privacyMode === 'shareable' && sharingEnabled === false && (
        <Text size="xs" c="dimmed">
          {SHARING_DISABLED_HINT}
        </Text>
      )}
    </Stack>
  );
}
