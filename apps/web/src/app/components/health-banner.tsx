import type { HealthResponse } from '@codebase-ai/contracts';
import { Alert, ColorSwatch, List, Tooltip } from '@mantine/core';
import { IconAlertTriangle } from '@tabler/icons-react';
import type { HealthState } from '../hooks/use-health';

function problems(health: HealthResponse): string[] {
  const found: string[] = [];
  if (health.database.status !== 'up')
    found.push('The database is not reachable.');
  if (health.inference.status !== 'up') {
    found.push('The local inference runtime is not reachable.');
  } else {
    for (const model of [
      health.inference.chatModel,
      health.inference.embeddingModel,
    ]) {
      if (!model.available) found.push(`Model ${model.name} is not installed.`);
    }
  }
  return found;
}

const STATUS_COLORS: Record<HealthState['status'], string> = {
  checking: 'gray',
  ok: 'green',
  degraded: 'yellow',
  unreachable: 'red',
};

export function HealthStatus({ state }: { state: HealthState }) {
  const label = `API Status: ${state.status}`;
  return (
    <Tooltip label={label} events={{ hover: true, focus: true, touch: true }}>
      <ColorSwatch
        component="span"
        size={12}
        color={`var(--mantine-color-${STATUS_COLORS[state.status]}-6)`}
        withShadow={false}
        role="status"
        aria-label={label}
        tabIndex={0}
      />
    </Tooltip>
  );
}

export function HealthProblems({ state }: { state: HealthState }) {
  const details = 'health' in state ? problems(state.health) : [];
  if (details.length === 0) return null;
  return (
    <Alert
      role="status"
      color="yellow"
      title="Some local services need attention"
      icon={<IconAlertTriangle />}
    >
      <List size="sm">
        {details.map((detail) => (
          <List.Item key={detail}>{detail}</List.Item>
        ))}
      </List>
    </Alert>
  );
}
