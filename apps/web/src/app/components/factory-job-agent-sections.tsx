import { Badge, Group, Stack, Table, Text } from '@mantine/core';
import type {
  FactoryAgentRole,
  FactoryJobArtifact,
  FactoryJobStepCost,
} from '../api/factory';
import { parseIntakeArtifact } from '../utils/factory-intake';
import { ROLE_LABELS } from '../utils/factory-models';
import { formatUsd } from '../utils/format-usd';
import { FactoryMarkdown } from './factory-markdown';

const VERDICT_COLOR: Record<string, string> = {
  ACCEPT: 'green',
  NEEDS_INFO: 'yellow',
  REJECT: 'red',
};

const RISK_COLOR: Record<string, string> = {
  low: 'green',
  medium: 'yellow',
  high: 'red',
};

export function FactoryIntakeSummary({
  artifact,
}: {
  artifact: FactoryJobArtifact;
}) {
  const intake = parseIntakeArtifact(artifact.body);
  if (!intake) return <Text size="sm">{artifact.body}</Text>;
  return (
    <Stack gap="xs">
      <Group gap="xs">
        {artifact.verdict && (
          <Badge color={VERDICT_COLOR[artifact.verdict] ?? 'gray'}>
            {artifact.verdict}
          </Badge>
        )}
        <Badge variant="light" color={RISK_COLOR[intake.risk] ?? 'gray'}>
          {intake.risk} risk
        </Badge>
        {intake.surfaces.map((surface) => (
          <Badge key={surface} variant="outline" color="gray">
            {surface}
          </Badge>
        ))}
      </Group>
      <Text size="sm">{intake.summary}</Text>
      {intake.question && (
        <Text size="sm">Question asked: {intake.question}</Text>
      )}
      {intake.reason && <Text size="sm">Reason: {intake.reason}</Text>}
    </Stack>
  );
}

export function FactoryEvidencePaths({
  artifact,
}: {
  artifact: FactoryJobArtifact;
}) {
  if (!artifact.evidencePaths || artifact.evidencePaths.length === 0) {
    return null;
  }
  return (
    <section aria-label="Evidence read">
      <Text size="xs" c="dimmed" mt="sm" mb={2}>
        Evidence read (paths only)
      </Text>
      <Stack gap={0} component="ul" m={0} pl="md">
        {artifact.evidencePaths.map((path) => (
          <li key={path}>
            <Text size="xs" ff="monospace">
              {path}
            </Text>
          </li>
        ))}
      </Stack>
    </section>
  );
}

export function FactoryArtifactBody({
  artifact,
}: {
  artifact: FactoryJobArtifact;
}) {
  if (artifact.kind === 'intake') {
    return <FactoryIntakeSummary artifact={artifact} />;
  }
  return (
    <>
      <FactoryMarkdown source={artifact.body} />
      <FactoryEvidencePaths artifact={artifact} />
    </>
  );
}

export function FactoryStepCosts({ steps }: { steps: FactoryJobStepCost[] }) {
  if (steps.length === 0) {
    return (
      <Text size="sm" c="dimmed">
        No model has been called yet.
      </Text>
    );
  }
  return (
    <Table aria-label="Cost by step" withTableBorder>
      <Table.Thead>
        <Table.Tr>
          <Table.Th>Step</Table.Th>
          <Table.Th>Connection and model</Table.Th>
          <Table.Th>Prompt</Table.Th>
          <Table.Th>Calls</Table.Th>
          <Table.Th>Cost</Table.Th>
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {steps.map((step) => (
          <Table.Tr
            key={`${step.role}-${step.connectionId}-${step.model}-${step.promptVersion}`}
          >
            <Table.Td>
              {ROLE_LABELS[step.role as FactoryAgentRole] ?? step.role}
            </Table.Td>
            <Table.Td>
              {step.connectionId} · {step.model}
            </Table.Td>
            <Table.Td>{step.promptVersion}</Table.Td>
            <Table.Td>{step.calls}</Table.Td>
            <Table.Td>
              {formatUsd(step.costUsd)}
              {step.costEstimated ? ' (estimated)' : ''}
            </Table.Td>
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}
