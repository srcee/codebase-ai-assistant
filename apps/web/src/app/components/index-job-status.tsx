import type {
  IndexJobStatus as JobStatus,
  LatestIndexJobResponse,
} from '@codebase-ai/contracts';
import { Button, Group, Stack, Text, ThemeIcon } from '@mantine/core';
import {
  IconCircleCheck,
  IconClock,
  IconLoader2,
  IconRefresh,
  IconX,
} from '@tabler/icons-react';
import { formatDuration } from '../utils/format-duration';
import { formatRelativeTime } from '../utils/format-relative-time';
import { jobCounts, jobDurationMs } from '../utils/job-counts';
import classes from './index-job-status.module.css';
import { RunCounts } from './run-counts';

interface IndexJobStatusProps {
  latest: LatestIndexJobResponse | null;
  /** Shown as "Retry" on a failed job. */
  onRetry: () => void;
  retrying: boolean;
}

// Undefined uses the theme accent.
const JOB_STYLES: Record<
  JobStatus,
  { color: string | undefined; Icon: typeof IconClock }
> = {
  queued: { color: 'gray', Icon: IconClock },
  running: { color: undefined, Icon: IconLoader2 },
  succeeded: { color: 'green', Icon: IconCircleCheck },
  failed: { color: 'red', Icon: IconX },
};

/** When the run ended and how long it took, or that it is still going. */
function timing(latest: LatestIndexJobResponse): string {
  const { job } = latest;
  if (!job.finishedAt) {
    return job.status === 'queued'
      ? 'waiting to start'
      : `started ${formatRelativeTime(job.startedAt ?? job.createdAt)}`;
  }
  const duration = jobDurationMs(job);
  const ended = formatRelativeTime(job.finishedAt);
  return duration === null
    ? `finished ${ended}`
    : `finished ${ended}, took ${formatDuration(duration)}`;
}

export function IndexJobStatus({
  latest,
  onRetry,
  retrying,
}: IndexJobStatusProps) {
  if (!latest)
    return (
      <Text size="sm" c="dimmed">
        Not indexed yet.
      </Text>
    );
  const { job, issues } = latest;
  const removed = issues.filter((issue) => issue.status === 'removed');
  const skippedOrFailed = issues.filter((issue) => issue.status !== 'removed');
  const counts = jobCounts(job, removed.length);
  const { color, Icon } = JOB_STYLES[job.status];
  const active = job.status === 'queued' || job.status === 'running';
  return (
    <Stack gap="xs" aria-label="Latest job">
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <ThemeIcon size="sm" variant="light" color={color} aria-hidden>
          <Icon size={14} />
        </ThemeIcon>
        <Text size="sm">
          Job {job.status}, {timing(latest)}.
        </Text>
      </Group>
      {active ? (
        <>
          {/* The total is only known when the run ends, so the bar cannot show a share. */}
          <div
            role="progressbar"
            aria-label="Indexing progress"
            className={classes.indeterminate}
          />
          <Text size="xs" c="dimmed">
            {counts.processed} files checked so far, {counts.changed} new or
            changed.
          </Text>
        </>
      ) : (
        <RunCounts counts={counts} />
      )}
      {job.errorSummary && (
        <Text size="sm" c="red">
          {job.errorSummary}
        </Text>
      )}
      {job.status === 'failed' && (
        <Group>
          <Button
            variant="light"
            color="red"
            size="xs"
            leftSection={<IconRefresh size={14} />}
            onClick={onRetry}
            disabled={retrying}
          >
            Retry
          </Button>
        </Group>
      )}
      {removed.length > 0 && (
        <details className={classes.issues} open>
          <summary>{removed.length} removed files</summary>
          <Text size="xs" c="dimmed">
            These files are gone from the folder, so their index was deleted. A
            moved file is indexed again at its new place by the next re-index.
          </Text>
          <ul aria-label="Removed files">
            {removed.map((issue) => (
              <li key={issue.relativePath}>{issue.relativePath}</li>
            ))}
          </ul>
        </details>
      )}
      {skippedOrFailed.length > 0 && (
        <details className={classes.issues}>
          <summary>
            {skippedOrFailed.length} files currently skipped or failed
          </summary>
          <Text size="xs" c="dimmed">
            The state of the source now, not only of this run.
          </Text>
          <ul aria-label="Skipped or failed files">
            {skippedOrFailed.map((issue) => (
              <li key={issue.relativePath}>
                {issue.relativePath}: {issue.status}
                {issue.reason && ` (${issue.reason})`}
              </li>
            ))}
          </ul>
        </details>
      )}
    </Stack>
  );
}
