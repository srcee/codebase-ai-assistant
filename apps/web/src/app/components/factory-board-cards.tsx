import { Anchor, Badge, Button, Group, Text } from '@mantine/core';
import { IconBrandGithub } from '@tabler/icons-react';
import type { DragEvent } from 'react';
import type { FactoryIssue, FactoryJob } from '../api/factory';
import {
  isActiveJob,
  stepLabel,
  waitReasonLabel,
} from '../utils/factory-board';
import { formatUsd } from '../utils/format-usd';
import { formatDuration } from '../utils/format-duration';
import classes from './factory-board.module.css';

interface DragHandlers {
  onDragStart: (event: DragEvent<HTMLLIElement>) => void;
  onDragEnd: () => void;
}

interface FactoryIssueCardProps extends DragHandlers {
  issue: FactoryIssue;
  onQueue: () => void;
}

export function FactoryIssueCard({
  issue,
  onQueue,
  onDragStart,
  onDragEnd,
}: FactoryIssueCardProps) {
  return (
    <li
      className={`${classes.card} ${classes.draggable}`}
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <IconBrandGithub
          size={14}
          aria-hidden
          style={{ flex: '0 0 auto', marginTop: 3 }}
        />
        <Anchor
          className={classes.title}
          href={issue.url}
          target="_blank"
          rel="noreferrer"
          size="sm"
        >
          #{issue.number} {issue.title}
        </Anchor>
      </Group>
      <Group justify="space-between" mt={4}>
        <Text size="xs" c="dimmed">
          {issue.author}
        </Text>
        <Button
          size="compact-xs"
          variant="light"
          aria-label={`Queue issue #${issue.number}`}
          onClick={onQueue}
        >
          Queue
        </Button>
      </Group>
    </li>
  );
}

interface FactoryJobCardProps extends DragHandlers {
  job: FactoryJob;
  now: number;
  onOpen: () => void;
  onRun: () => void;
  onReject: () => void;
}

export function FactoryJobCard({
  job,
  now,
  onOpen,
  onRun,
  onReject,
  onDragStart,
  onDragEnd,
}: FactoryJobCardProps) {
  const active = isActiveJob(job);
  const started = new Date(job.startedAt ?? job.createdAt).getTime();
  const ended = job.finishedAt ? new Date(job.finishedAt).getTime() : now;
  return (
    <li
      className={`${classes.card} ${active ? classes.draggable : ''}`}
      draggable={active}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
    >
      <Anchor
        component="button"
        type="button"
        size="sm"
        ta="left"
        className={classes.title}
        aria-label={`Open job for issue #${job.issueNumber}`}
        onClick={onOpen}
      >
        #{job.issueNumber} {job.issueTitle}
      </Anchor>
      <Group gap={6} mt={4}>
        <Badge size="sm" variant="light">
          {stepLabel(job.status)}
        </Badge>
        {job.roundCount > 0 && (
          <Text size="xs" c="dimmed">
            Round {job.roundCount}
          </Text>
        )}
        <Text size="xs" c="dimmed">
          {formatDuration(ended - started)}
        </Text>
        {job.costUsd > 0 && (
          <Text size="xs" c="dimmed" aria-label="Cost so far">
            {formatUsd(job.costUsd)}
          </Text>
        )}
      </Group>
      {job.waitReason && (
        <Text size="xs" c="dimmed" mt={2}>
          {waitReasonLabel(job.waitReason)}
        </Text>
      )}
      {job.status === 'queued' && job.waitReason === 'awaiting_run' && (
        <Button
          mt={4}
          mr={4}
          size="compact-xs"
          variant="light"
          aria-label={`Run issue #${job.issueNumber}`}
          onClick={onRun}
        >
          Run
        </Button>
      )}
      {active && (
        <Button
          mt={4}
          size="compact-xs"
          variant="subtle"
          color="red"
          aria-label={`Reject issue #${job.issueNumber}`}
          onClick={onReject}
        >
          Reject
        </Button>
      )}
    </li>
  );
}
