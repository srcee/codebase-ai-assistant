import { Badge, Group } from '@mantine/core';
import type { JobCounts } from '../utils/job-counts';

interface RunCountsProps {
  counts: JobCounts;
}

/** What one run did, in plain terms: the counts are of that run, not of the whole source. */
export function RunCounts({ counts }: RunCountsProps) {
  return (
    <Group gap={6} role="list" aria-label="Run counts">
      <Count value={counts.changed} label="new or changed" />
      <Count value={counts.unchanged} label="unchanged" />
      <Count value={counts.removed} label="removed" />
      <Count value={counts.skipped} label="skipped" />
      <Count
        value={counts.failed}
        label="failed"
        color={counts.failed > 0 ? 'red' : undefined}
      />
      <Count value={counts.chunks} label="chunks written" />
    </Group>
  );
}

function Count({
  value,
  label,
  color = 'gray',
}: {
  value: number;
  label: string;
  color?: string;
}) {
  return (
    <Badge role="listitem" variant="light" color={color} tt="none" fw={500}>
      {value} {label}
    </Badge>
  );
}
