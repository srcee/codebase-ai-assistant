import type {
  SourceOrigin,
  SourceStatus,
  UploadLimits,
} from '@codebase-ai/contracts';
import {
  Alert,
  Badge,
  Button,
  Card,
  Group,
  Loader,
  Stack,
  Text,
  ThemeIcon,
} from '@mantine/core';
import {
  IconAlertCircle,
  IconChevronDown,
  IconChevronRight,
  IconCloudUpload,
  IconFolder,
  IconGitBranch,
  IconRefresh,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { deleteResource, errorMessage } from '../api/http';
import { useIndexJob } from '../hooks/use-index-job';
import type { SourceRef } from '../types/source-ref';
import { sourcePath } from '../utils/source-paths';
import { summarizeLatestJob } from '../utils/summarize-latest-job';
import { ChangesBadge } from './changes-badge';
import { SourceFiles } from './source-files';
import { ConfirmButton } from './confirm-button';
import { IndexJobStatus } from './index-job-status';
import classes from './source-card.module.css';

// Undefined uses the theme accent.
const STATUS_COLORS: Record<SourceStatus, string | undefined> = {
  registered: 'gray',
  indexing: undefined,
  ready: 'green',
  failed: 'red',
};

interface SourceCardProps {
  source: SourceRef;
  name: string;
  /** Path relative to its allowed root; null for uploads or a root that is gone. */
  relativePath: string | null;
  status: SourceStatus;
  origin: SourceOrigin;
  uploadLimits: UploadLimits;
  /** Changes when a job was started from outside the card, so it reads the latest job again. */
  refreshSignal?: number;
  onChanged: () => void;
  onDeleted: (id: string) => void;
}

export function SourceCard({
  source,
  name,
  relativePath,
  status,
  origin,
  uploadLimits,
  refreshSignal,
  onChanged,
  onDeleted,
}: SourceCardProps) {
  const job = useIndexJob(source, onChanged);
  const [error, setError] = useState<string | null>(null);
  // Until the user chooses, a failed job opens the details so the reason is not hidden.
  const [chosenOpen, setChosenOpen] = useState<boolean | null>(null);
  const action = 'Re-index';
  const busy = job.active || job.starting;
  const { refresh } = job;

  useEffect(() => {
    if (refreshSignal) void refresh();
  }, [refreshSignal, refresh]);

  const remove = async () => {
    try {
      await deleteResource(sourcePath(source));
      onDeleted(source.id);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  const failed = job.latest?.job.status === 'failed';
  const open = chosenOpen ?? failed;
  const shownError = error ?? job.error;
  const Icon =
    source.kind === 'codebase'
      ? IconGitBranch
      : origin === 'upload'
        ? IconCloudUpload
        : IconFolder;
  return (
    <Card component="li" withBorder padding="md" aria-label={name}>
      <Group justify="space-between" align="flex-start" gap="sm">
        <Group gap="sm" wrap="nowrap" className={classes.identity}>
          <ThemeIcon size="lg" variant="light" aria-hidden>
            <Icon size={20} stroke={1.6} />
          </ThemeIcon>
          <Stack gap={2} className={classes.identity}>
            <Group gap="xs">
              <Text fw={600}>{name}</Text>
              <Badge
                variant="light"
                color={STATUS_COLORS[status]}
                leftSection={
                  status === 'indexing' ? <Loader size={10} /> : undefined
                }
              >
                {status}
              </Badge>
              <Badge variant="outline" color="gray">
                {origin === 'upload' ? 'uploaded' : 'linked'}
              </Badge>
              {source.kind === 'collection' && (
                <ChangesBadge
                  collectionId={source.id}
                  refreshKey={job.latest?.job.finishedAt ?? null}
                />
              )}
            </Group>
            <Text size="xs" c="dimmed" ff="monospace" truncate>
              {origin === 'upload'
                ? 'Uploaded files'
                : (relativePath ?? 'Folder outside the allowed roots')}
            </Text>
            <Text size="xs" c={failed ? 'red' : 'dimmed'}>
              {summarizeLatestJob(job.latest)}
            </Text>
          </Stack>
        </Group>
        <Group gap="xs" wrap="nowrap">
          <Button
            variant="subtle"
            color="gray"
            size="xs"
            aria-label={`${open ? 'Hide' : 'Show'} details of ${name}`}
            aria-expanded={open}
            leftSection={
              open ? (
                <IconChevronDown size={14} />
              ) : (
                <IconChevronRight size={14} />
              )
            }
            onClick={() => setChosenOpen(!open)}
          >
            Details
          </Button>
          <Button
            variant="light"
            size="xs"
            aria-label={`${action} ${name}`}
            disabled={busy}
            leftSection={
              busy ? <Loader size={12} /> : <IconRefresh size={14} />
            }
            onClick={() => void job.start()}
          >
            {busy ? 'Indexing…' : action}
          </Button>
          <ConfirmButton
            label={`Delete ${name}`}
            disabled={job.starting}
            onConfirm={() => void remove()}
          />
        </Group>
      </Group>
      {!open && shownError && (
        <Alert role="alert" color="red" mt="sm" icon={<IconAlertCircle />}>
          {shownError}
        </Alert>
      )}
      {open && (
        <div className={classes.details}>
          <div className={classes.block}>
            <IndexJobStatus
              latest={job.latest}
              retrying={busy}
              onRetry={() => void job.start()}
            />
            {shownError && (
              <Alert
                role="alert"
                color="red"
                mt="sm"
                icon={<IconAlertCircle />}
              >
                {shownError}
              </Alert>
            )}
          </div>
          {origin === 'upload' && (
            <div className={classes.block}>
              <SourceFiles
                sourceId={source.id}
                sourceName={name}
                kind={
                  source.kind === 'codebase'
                    ? 'code_repository'
                    : 'document_collection'
                }
                limits={uploadLimits}
                syncing={job.active}
                onChanged={() => void job.refresh()}
              />
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
