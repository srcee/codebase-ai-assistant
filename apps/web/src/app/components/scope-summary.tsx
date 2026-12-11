import type {
  CodebaseResponse,
  DocumentCollectionResponse,
  PrivacyMode,
  ProjectResponse,
} from '@codebase-ai/contracts';
import { Group, Stack, Text } from '@mantine/core';
import type { ChatScope } from '../types/chat-scope';
import { SHARING_DISABLED_HINT } from '../utils/privacy-labels';
import { PrivacyBadge } from './privacy-badge';

interface ScopeSummaryProps {
  scope: ChatScope | null;
  projects: ProjectResponse[];
  codebases: CodebaseResponse[];
  collections: DocumentCollectionResponse[];
  /** Null while the setting is loading. */
  sharingEnabled: boolean | null;
}

interface Summary {
  mode: PrivacyMode;
  detail: string | null;
  anyPublic: boolean;
}

function summarize({
  scope,
  projects,
  codebases,
  collections,
}: ScopeSummaryProps): Summary | null {
  if (!scope) return null;
  if (scope.kind === 'project') {
    const project = projects.find((item) => item.id === scope.id);
    if (!project) return null;
    const total = project.shareableSourceCount + project.localSourceCount;
    return {
      mode: project.effectiveMode,
      detail: `${project.shareableSourceCount} of ${total} sources public`,
      anyPublic: project.shareableSourceCount > 0,
    };
  }
  const source = [...codebases, ...collections].find(
    (item) => item.id === scope.id,
  );
  return source
    ? {
        mode: source.privacyMode,
        detail: null,
        anyPublic: source.privacyMode === 'shareable',
      }
    : null;
}

export function ScopeSummary(props: ScopeSummaryProps) {
  const summary = summarize(props);
  if (!summary) return null;
  return (
    <Stack gap={4}>
      <Group gap="xs">
        <PrivacyBadge mode={summary.mode} />
        {summary.detail && (
          <Text size="xs" c="dimmed">
            {summary.detail}
          </Text>
        )}
      </Group>
      {summary.anyPublic && props.sharingEnabled === false && (
        <Text size="xs" c="dimmed">
          {SHARING_DISABLED_HINT}
        </Text>
      )}
    </Stack>
  );
}
