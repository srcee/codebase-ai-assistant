import type {
  CodebaseResponse,
  DocumentCollectionResponse,
  ProjectResponse,
} from '@codebase-ai/contracts';
import {
  Badge,
  Group,
  Loader,
  Stack,
  Text,
  Title,
  UnstyledButton,
} from '@mantine/core';
import { projectStatus } from '../utils/project-status';
import { PrivacyBadge } from './privacy-badge';
import classes from './projects-view.module.css';

interface ProjectSummaryCardProps {
  project: ProjectResponse;
  codebases: CodebaseResponse[];
  collections: DocumentCollectionResponse[];
  onOpen: () => void;
}

const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

/** The overview of a project: what it holds and whether it is healthy; the details are one click away. */
export function ProjectSummaryCard({
  project,
  codebases,
  collections,
  onOpen,
}: ProjectSummaryCardProps) {
  const status = projectStatus(
    [...codebases, ...collections].map((source) => source.status),
  );
  return (
    <UnstyledButton
      onClick={onOpen}
      aria-label={`Open ${project.name}`}
      className={classes.summaryCard}
    >
      <Stack gap="xs" h="100%">
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Title order={2} size="h4" lineClamp={1}>
            {project.name}
          </Title>
          <PrivacyBadge mode={project.privacyMode} />
        </Group>
        <Text size="sm" c="dimmed" lineClamp={2} mih="2.6em">
          {project.description ?? 'No description'}
        </Text>
        <Group gap="xs" mt="auto">
          <Badge
            variant="light"
            color={status.color}
            leftSection={
              status.label === 'Indexing' ? <Loader size={10} /> : undefined
            }
          >
            {status.label}
          </Badge>
          <Text size="xs" c="dimmed">
            {plural(codebases.length, 'repository', 'repositories')} ·{' '}
            {plural(
              collections.length,
              'documentation source',
              'documentation sources',
            )}
          </Text>
        </Group>
      </Stack>
    </UnstyledButton>
  );
}
