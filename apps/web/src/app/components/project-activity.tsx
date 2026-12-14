import type {
  IndexJobHistoryItem,
  IndexJobStatus,
} from '@codebase-ai/contracts';
import {
  Alert,
  Badge,
  Group,
  SegmentedControl,
  Stack,
  Text,
  Timeline,
} from '@mantine/core';
import { IconAlertCircle } from '@tabler/icons-react';
import { useMemo, useState } from 'react';
import { useIndexHistory } from '../hooks/use-index-history';
import { formatDuration } from '../utils/format-duration';
import { formatRelativeTime } from '../utils/format-relative-time';
import { jobCounts, jobDurationMs } from '../utils/job-counts';
import { RunCounts } from './run-counts';

interface ActivitySource {
  id: string;
  name: string;
  /** Changes when the source's status changes, so a finished run shows up. */
  status: string;
}

interface ProjectActivityProps {
  sources: ActivitySource[];
}

interface Run extends IndexJobHistoryItem {
  sourceName: string;
}

type Filter = 'all' | 'failed';

const STATUS_COLORS: Record<IndexJobStatus, string> = {
  queued: 'gray',
  running: 'blue',
  succeeded: 'green',
  failed: 'red',
};

/** Every run of every source of a project in one timeline, newest first. */
export function ProjectActivity({ sources }: ProjectActivityProps) {
  const [filter, setFilter] = useState<Filter>('all');
  const { histories, errors } = useIndexHistory(
    sources.map((source) => ({ id: source.id, refreshKey: source.status })),
  );

  const runs = useMemo(
    () =>
      sources
        .flatMap((source) =>
          (histories[source.id]?.items ?? []).map(
            (item): Run => ({
              ...item,
              sourceName: source.name,
            }),
          ),
        )
        .filter((run) => filter === 'all' || run.job.status === 'failed')
        .sort((a, b) => b.job.createdAt.localeCompare(a.job.createdAt)),
    [sources, histories, filter],
  );

  return (
    <Stack gap="md">
      <Group justify="space-between">
        <Text size="sm" c="dimmed">
          Every re-index of this project&apos;s sources, newest first.
        </Text>
        <SegmentedControl
          size="xs"
          aria-label="Filter runs"
          value={filter}
          onChange={(value) => setFilter(value as Filter)}
          data={[
            { value: 'all', label: 'All' },
            { value: 'failed', label: 'Failed' },
          ]}
        />
      </Group>
      {errors.map((message) => (
        <Alert
          key={message}
          role="alert"
          color="red"
          icon={<IconAlertCircle />}
        >
          {message}
        </Alert>
      ))}
      {runs.length === 0 ? (
        <Text size="sm" c="dimmed">
          {filter === 'failed' ? 'No failed runs.' : 'No re-index yet.'}
        </Text>
      ) : (
        <Timeline bulletSize={14} lineWidth={2}>
          {runs.map((run) => (
            <RunItem key={run.job.id} run={run} />
          ))}
        </Timeline>
      )}
    </Stack>
  );
}

function RunItem({ run }: { run: Run }) {
  const { job } = run;
  const duration = jobDurationMs(job);
  const when = formatRelativeTime(job.finishedAt ?? job.createdAt);
  return (
    <Timeline.Item
      color={STATUS_COLORS[job.status]}
      title={
        <Group gap="xs">
          <Text span fw={600} size="sm">
            {run.sourceName}
          </Text>
          <Badge variant="light" color={STATUS_COLORS[job.status]}>
            {job.status}
          </Badge>
        </Group>
      }
    >
      <Text size="xs" c="dimmed" mb={6}>
        {job.finishedAt ? when : 'in progress'}
        {duration !== null && `, took ${formatDuration(duration)}`}
      </Text>
      {job.status === 'running' || job.status === 'queued' ? (
        <Text size="xs" c="dimmed">
          {job.filesDiscovered} files checked so far.
        </Text>
      ) : (
        <RunCounts counts={jobCounts(job, run.filesRemoved)} />
      )}
      {job.errorSummary && (
        <Text size="sm" c="red" mt={6}>
          {job.errorSummary}
        </Text>
      )}
    </Timeline.Item>
  );
}
