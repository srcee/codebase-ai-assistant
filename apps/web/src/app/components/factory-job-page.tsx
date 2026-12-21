import {
  Alert,
  Badge,
  Button,
  Group,
  Paper,
  Stack,
  Text,
  Title,
} from '@mantine/core';
import { IconAlertCircle, IconArrowLeft } from '@tabler/icons-react';
import { useCallback, useEffect, useState } from 'react';
import {
  type FactoryJobDetail,
  getFactoryJob,
  pauseFactoryJob,
  resumeFactoryJob,
  runFactoryGate,
  runFactoryJob,
} from '../api/factory';
import { errorMessage } from '../api/http';
import {
  isActiveJob,
  stepLabel,
  waitReasonLabel,
} from '../utils/factory-board';
import { formatUsd } from '../utils/format-usd';
import { formatBytes } from '../utils/format-bytes';
import {
  FactoryArtifactBody,
  FactoryStepCosts,
} from './factory-job-agent-sections';
import { FactoryRejectDialog } from './factory-reject-dialog';

const POLL_MS = 5_000;

interface FactoryJobPageProps {
  jobId: string;
  onBack: () => void;
}

const RESULT_COLOR = { pass: 'green', fail: 'red', error: 'orange' } as const;

export function FactoryJobPage({ jobId, onBack }: FactoryJobPageProps) {
  const [detail, setDetail] = useState<FactoryJobDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [rejecting, setRejecting] = useState(false);
  const [busy, setBusy] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setDetail(await getFactoryJob(jobId));
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  }, [jobId]);

  useEffect(() => {
    void refresh();
    const timer = setInterval(() => void refresh(), POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  const act = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const back = (
    <Button
      variant="subtle"
      color="gray"
      size="compact-sm"
      leftSection={<IconArrowLeft size={14} />}
      onClick={onBack}
      style={{ alignSelf: 'flex-start' }}
    >
      Back to board
    </Button>
  );

  if (!detail) {
    return (
      <Stack gap="sm">
        {back}
        {error ? (
          <Alert
            color="yellow"
            icon={<IconAlertCircle />}
            title="Job unavailable"
          >
            {error}
          </Alert>
        ) : (
          <Text size="sm">Loading job…</Text>
        )}
      </Stack>
    );
  }

  const { job, events, rounds, artifacts, costUsd, stepCosts } = detail;
  const roundNumberOf = (roundId: string | null) =>
    rounds.find((round) => round.id === roundId)?.roundNumber;

  return (
    <Stack gap="md" aria-label={`Job for issue #${job.issueNumber}`}>
      {back}
      {error && (
        <Alert
          color="yellow"
          icon={<IconAlertCircle />}
          title="Eddie unavailable"
        >
          {error}
        </Alert>
      )}
      <Group justify="space-between" align="flex-start">
        <Stack gap={4}>
          <Title order={3} size="h4">
            #{job.issueNumber} {job.issueTitle}
          </Title>
          <Group gap="xs">
            <Badge variant="light">{stepLabel(job.status)}</Badge>
            {job.waitReason && (
              <Badge variant="outline" color="gray">
                {waitReasonLabel(job.waitReason)}
              </Badge>
            )}
            {job.branch && <Text size="xs">Branch {job.branch}</Text>}
            {job.diskUsageBytes !== null && (
              <Text size="xs" c="dimmed">
                Disk use {formatBytes(job.diskUsageBytes)}
              </Text>
            )}
            <Badge variant="light" color="teal">
              Cost {formatUsd(costUsd)}
            </Badge>
            {job.risk && (
              <Badge variant="light" color="orange">
                {job.risk} risk
              </Badge>
            )}
            {job.surfaces.map((surface) => (
              <Badge key={surface} variant="outline" color="gray">
                {surface}
              </Badge>
            ))}
          </Group>
        </Stack>
        <Group gap="xs">
          {job.status === 'queued' && !job.runRequested && (
            <Button
              size="xs"
              loading={busy}
              onClick={() => void act(() => runFactoryJob(job.id))}
            >
              Run
            </Button>
          )}
          {job.status === 'build' && (
            <Button
              size="xs"
              loading={busy}
              onClick={() => void act(() => runFactoryGate(job.id))}
            >
              Run gate
            </Button>
          )}
          {job.status === 'paused' ? (
            <Button
              size="xs"
              variant="light"
              loading={busy}
              onClick={() => void act(() => resumeFactoryJob(job.id))}
            >
              Resume
            </Button>
          ) : (
            [
              'queued',
              'intake',
              'spec',
              'build',
              'gate',
              'review',
              'approve',
            ].includes(job.status) && (
              <Button
                size="xs"
                variant="light"
                loading={busy}
                onClick={() => void act(() => pauseFactoryJob(job.id))}
              >
                Pause
              </Button>
            )
          )}
          {isActiveJob(job) && (
            <Button
              size="xs"
              variant="light"
              color="red"
              onClick={() => setRejecting(true)}
            >
              Reject
            </Button>
          )}
        </Group>
      </Group>

      <section>
        <Title order={4} size="h5" mb="xs">
          Cost by step
        </Title>
        <FactoryStepCosts steps={stepCosts} />
      </section>

      <section>
        <Title order={4} size="h5" mb="xs">
          Timeline
        </Title>
        <Stack
          gap="xs"
          component="ol"
          aria-label="Job timeline"
          m={0}
          p={0}
          style={{ listStyle: 'none' }}
        >
          {events.map((event) => (
            <li key={event.id}>
              <Text size="sm">
                {event.fromStatus ? `${event.fromStatus} → ` : ''}
                <strong>{event.toStatus}</strong>
                {event.waitReason
                  ? ` (${waitReasonLabel(event.waitReason)})`
                  : ''}
                {' · '}
                {event.reasonCode}
                {' · '}
                {event.actor}
              </Text>
              <Text size="xs" c="dimmed">
                {new Date(event.createdAt).toLocaleString()}
                {event.note ? ` · ${event.note}` : ''}
              </Text>
            </li>
          ))}
        </Stack>
      </section>

      <section>
        <Title order={4} size="h5" mb="xs">
          Rounds
        </Title>
        {rounds.length === 0 ? (
          <Text size="sm" c="dimmed">
            No gate has run yet.
          </Text>
        ) : (
          <Stack
            gap="xs"
            component="ul"
            aria-label="Job rounds"
            m={0}
            p={0}
            style={{ listStyle: 'none' }}
          >
            {rounds.map((round) => (
              <li key={round.id}>
                <Group gap="xs">
                  <Text size="sm">Round {round.roundNumber}</Text>
                  {round.gateResult ? (
                    <Badge
                      color={RESULT_COLOR[round.gateResult]}
                      variant="light"
                    >
                      Gate {round.gateResult}
                    </Badge>
                  ) : (
                    <Badge variant="light" color="gray">
                      Running
                    </Badge>
                  )}
                  <Text size="xs" c="dimmed">
                    {new Date(round.startedAt).toLocaleString()}
                  </Text>
                </Group>
              </li>
            ))}
          </Stack>
        )}
      </section>

      <section>
        <Title order={4} size="h5" mb="xs">
          Artifacts
        </Title>
        {artifacts.length === 0 ? (
          <Text size="sm" c="dimmed">
            No artifacts yet.
          </Text>
        ) : (
          <Stack gap="sm">
            {artifacts.map((artifact) => (
              <Paper
                key={artifact.id}
                withBorder
                p="sm"
                aria-label={`${artifact.kind} artifact`}
              >
                <Text size="xs" c="dimmed" mb="xs">
                  {artifact.kind}
                  {roundNumberOf(artifact.roundId) !== undefined
                    ? ` · round ${roundNumberOf(artifact.roundId)}`
                    : ''}
                  {artifact.verdict ? ` · ${artifact.verdict}` : ''}
                </Text>
                <FactoryArtifactBody artifact={artifact} />
              </Paper>
            ))}
          </Stack>
        )}
      </section>

      <FactoryRejectDialog
        job={rejecting ? job : null}
        onClose={() => setRejecting(false)}
        onRejected={refresh}
        onError={setError}
      />
    </Stack>
  );
}
