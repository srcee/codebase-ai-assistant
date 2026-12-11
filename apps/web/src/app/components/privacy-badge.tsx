import type { PrivacyMode } from '@codebase-ai/contracts';
import { Badge } from '@mantine/core';
import { IconLock, IconWorld } from '@tabler/icons-react';
import { privacyLabel } from '../utils/privacy-labels';

export function PrivacyBadge({ mode }: { mode: PrivacyMode }) {
  const isPublic = mode === 'shareable';
  const Icon = isPublic ? IconWorld : IconLock;
  return (
    <Badge
      variant="light"
      color={isPublic ? 'orange' : 'gray'}
      leftSection={<Icon size={10} aria-hidden />}
    >
      {privacyLabel(mode)}
    </Badge>
  );
}
