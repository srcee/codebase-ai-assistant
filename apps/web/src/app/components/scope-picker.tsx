import type { ProjectResponse } from '@codebase-ai/contracts';
import { NativeSelect } from '@mantine/core';
import { IconTarget } from '@tabler/icons-react';
import { privacyLabel } from '../utils/privacy-labels';

interface ScopePickerProps {
  projects: ProjectResponse[];
  /** The id of the chosen project. */
  value: string | null;
  onChange: (projectId: string | null) => void;
}

export function ScopePicker({ projects, value, onChange }: ScopePickerProps) {
  return (
    <NativeSelect
      label="Ask about"
      leftSection={<IconTarget size={16} />}
      value={value ?? ''}
      onChange={(event) => onChange(event.currentTarget.value || null)}
      // Native options cannot hold a badge, so the mode is part of the label.
      data={[
        { value: '', label: 'Choose a project' },
        ...projects.map((project) => ({
          value: project.id,
          label: `${project.name} (${privacyLabel(project.privacyMode).toLowerCase()})`,
        })),
      ]}
    />
  );
}
