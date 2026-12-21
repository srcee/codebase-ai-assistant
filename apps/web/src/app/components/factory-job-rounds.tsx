import { Badge, Group, Stack, Text } from '@mantine/core';
import type { FactoryJobArtifact, FactoryJobRound } from '../api/factory';
import { FactoryMarkdown } from './factory-markdown';

const GATE_COLOR = { pass: 'green', fail: 'red', error: 'orange' } as const;
const VERDICT_COLOR: Record<string, string> = { PASS: 'green', CHANGES: 'red' };

const TRIGGER_LABEL: Record<FactoryJobRound['trigger'], string> = {
  initial: 'First round',
  gate_failed: 'After a failed gate',
  changes: 'After requested changes',
  conflict: 'Resolving a conflict',
  human: 'Started by a person',
};

const EXIT_LABEL: Record<
  NonNullable<FactoryJobRound['builderExit']>,
  string
> = {
  completed: 'Builder finished',
  max_turns: 'Builder hit its turn limit',
  timeout: 'Builder timed out',
  error: 'Builder failed',
  policy_violation: 'Builder changed things outside its branch',
};

const REVIEW_LABEL: Record<string, string> = {
  review_code: 'Code review',
  review_security: 'Security review',
  review_ux: 'UX review',
  review_ui: 'UI review',
};

interface FactoryJobRoundsProps {
  rounds: FactoryJobRound[];
  artifacts: FactoryJobArtifact[];
}

/** One row per round: why it started, what the builder did, the gate, each reviewer, and what they found. */
export function FactoryJobRounds({ rounds, artifacts }: FactoryJobRoundsProps) {
  if (rounds.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        No round has started yet.
      </Text>
    );
  }
  return (
    <Stack
      gap="sm"
      component="ul"
      aria-label="Job rounds"
      m={0}
      p={0}
      style={{ listStyle: 'none' }}
    >
      {rounds.map((round) => {
        const reviews = artifacts.filter(
          (artifact) =>
            artifact.roundId === round.id && artifact.kind in REVIEW_LABEL,
        );
        const findings = reviews.filter(
          (artifact) => artifact.verdict === 'CHANGES',
        );
        return (
          <li key={round.id}>
            <Group gap="xs">
              <Text size="sm" fw={500}>
                Round {round.roundNumber}
              </Text>
              <Badge variant="outline" color="gray">
                {TRIGGER_LABEL[round.trigger]}
              </Badge>
              {round.builderExit && (
                <Badge
                  variant="light"
                  color={round.builderExit === 'completed' ? 'gray' : 'orange'}
                >
                  {EXIT_LABEL[round.builderExit]}
                </Badge>
              )}
              {round.gateResult ? (
                <Badge color={GATE_COLOR[round.gateResult]} variant="light">
                  Gate {round.gateResult}
                </Badge>
              ) : (
                <Badge variant="light" color="gray">
                  Running
                </Badge>
              )}
              {reviews.map((artifact) => (
                <Badge
                  key={artifact.id}
                  variant="light"
                  color={VERDICT_COLOR[artifact.verdict ?? ''] ?? 'gray'}
                >
                  {REVIEW_LABEL[artifact.kind]} {artifact.verdict}
                </Badge>
              ))}
              {round.diffStats && (
                <Text size="xs" c="dimmed">
                  {round.diffStats.files} files, +{round.diffStats.additions} −
                  {round.diffStats.deletions}
                </Text>
              )}
              <Text size="xs" c="dimmed">
                {new Date(round.startedAt).toLocaleString()}
              </Text>
            </Group>
            {findings.length > 0 && (
              <details>
                <summary>
                  <Text size="xs" component="span">
                    Findings ({findings.length})
                  </Text>
                </summary>
                <Stack gap="xs" mt="xs">
                  {findings.map((artifact) => (
                    <div key={artifact.id}>
                      <Text size="xs" c="dimmed">
                        {REVIEW_LABEL[artifact.kind]}
                      </Text>
                      <FactoryMarkdown source={artifact.body} />
                    </div>
                  ))}
                </Stack>
              </details>
            )}
          </li>
        );
      })}
    </Stack>
  );
}
