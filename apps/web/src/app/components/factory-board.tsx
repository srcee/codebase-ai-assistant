import { Group, Stack, Text, Title } from '@mantine/core';
import { useState, type DragEvent } from 'react';
import {
  type FactoryIssue,
  type FactoryJob,
  createFactoryJob,
  runFactoryJob,
} from '../api/factory';
import { errorMessage } from '../api/http';
import {
  type BoardColumn,
  type DragItem,
  MAIN_COLUMNS,
  SIDE_COLUMNS,
  backlogIssues,
  canDrop,
  jobsInColumn,
} from '../utils/factory-board';
import { FactoryIssueCard, FactoryJobCard } from './factory-board-cards';
import { FactoryRejectDialog } from './factory-reject-dialog';
import classes from './factory-board.module.css';

interface FactoryBoardProps {
  projectId: string;
  issues: FactoryIssue[];
  jobs: FactoryJob[];
  onOpenJob: (jobId: string) => void;
  onChanged: () => Promise<void> | void;
  onError: (message: string) => void;
}

export function FactoryBoard({
  projectId,
  issues,
  jobs,
  onOpenJob,
  onChanged,
  onError,
}: FactoryBoardProps) {
  const [dragging, setDragging] = useState<DragItem | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState<FactoryJob | null>(null);
  const now = Date.now();

  const queue = async (issueNumber: number) => {
    try {
      await createFactoryJob(projectId, issueNumber);
      await onChanged();
    } catch (caught) {
      onError(errorMessage(caught));
    }
  };

  const run = async (jobId: string) => {
    try {
      await runFactoryJob(jobId);
      await onChanged();
    } catch (caught) {
      onError(errorMessage(caught));
    }
  };

  const startDrag = (item: DragItem) => (event: DragEvent) => {
    event.dataTransfer?.setData('text/plain', 'factory-card');
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
    setDragging(item);
  };
  const endDrag = () => {
    setDragging(null);
    setOver(null);
  };

  const drop = (column: BoardColumn) => (event: DragEvent) => {
    event.preventDefault();
    const item = dragging;
    endDrag();
    if (!item || !canDrop(column, item)) return;
    if (column.dropAction === 'queue' && item.kind === 'issue') {
      void queue(item.issueNumber);
    } else if (column.dropAction === 'reject' && item.kind === 'job') {
      setRejecting(item.job);
    }
  };

  const renderColumn = (column: BoardColumn) => {
    const accepts = column.dropAction !== undefined;
    const active = dragging !== null && canDrop(column, dragging);
    const cards =
      column.id === 'backlog'
        ? backlogIssues(issues, jobs).map((issue) => (
            <FactoryIssueCard
              key={`issue-${issue.number}`}
              issue={issue}
              onQueue={() => void queue(issue.number)}
              onDragStart={startDrag({
                kind: 'issue',
                issueNumber: issue.number,
              })}
              onDragEnd={endDrag}
            />
          ))
        : jobsInColumn(column, jobs).map((job) => (
            <FactoryJobCard
              key={job.id}
              job={job}
              now={now}
              onOpen={() => onOpenJob(job.id)}
              onRun={() => void run(job.id)}
              onReject={() => setRejecting(job)}
              onDragStart={startDrag({ kind: 'job', job })}
              onDragEnd={endDrag}
            />
          ));
    return (
      <section
        key={column.id}
        aria-label={`${column.title} column`}
        className={[
          classes.column,
          accepts ? classes.dropTarget : '',
          active && over === column.id ? classes.dropActive : '',
        ].join(' ')}
        onDragOver={(event) => {
          if (!active) return;
          event.preventDefault();
          setOver(column.id);
        }}
        onDragLeave={() =>
          setOver((current) => (current === column.id ? null : current))
        }
        onDrop={drop(column)}
      >
        <Group justify="space-between" mb="xs">
          <Title order={4} size="h6">
            {column.title}
          </Title>
          <Text size="xs" c="dimmed">
            {cards.length}
          </Text>
        </Group>
        <ul
          className={classes.cards}
          aria-label={
            column.id === 'backlog'
              ? 'Factory issue queue'
              : `${column.title} cards`
          }
        >
          {cards}
        </ul>
      </section>
    );
  };

  return (
    <Stack gap="sm" aria-label="Factory board">
      <Text size="xs" c="dimmed">
        Drag a backlog card to Queued to start a job, or drag an active card to
        Rejected to stop it.
      </Text>
      <div className={classes.board}>{MAIN_COLUMNS.map(renderColumn)}</div>
      <div className={classes.sideLane} aria-label="Needs attention">
        {SIDE_COLUMNS.map(renderColumn)}
      </div>
      <FactoryRejectDialog
        job={rejecting}
        onClose={() => setRejecting(null)}
        onRejected={onChanged}
        onError={onError}
      />
    </Stack>
  );
}
