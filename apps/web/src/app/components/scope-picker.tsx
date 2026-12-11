import type {
  CodebaseResponse,
  DocumentCollectionResponse,
  PrivacyMode,
  ProjectResponse,
} from '@codebase-ai/contracts';
import { NativeSelect } from '@mantine/core';
import { IconTarget } from '@tabler/icons-react';
import type { ChatScope } from '../types/chat-scope';
import { privacyLabel } from '../utils/privacy-labels';

interface ScopePickerProps {
  projects: ProjectResponse[];
  codebases: CodebaseResponse[];
  collections: DocumentCollectionResponse[];
  value: ChatScope | null;
  onChange: (scope: ChatScope | null) => void;
}

interface Option {
  value: string;
  label: string;
}

const encode = (scope: ChatScope): string => `${scope.kind}:${scope.id}`;

// Native options cannot hold a badge, so the mode is part of the label.
const option =
  (kind: ChatScope['kind']) =>
  (item: { id: string; name: string; mode: PrivacyMode }): Option => ({
    value: encode({ kind, id: item.id }),
    label: `${item.name} (${privacyLabel(item.mode).toLowerCase()})`,
  });

function decode(value: string): ChatScope | null {
  const [kind, id] = value.split(':');
  return (kind === 'project' || kind === 'source') && id ? { kind, id } : null;
}

export function ScopePicker({
  projects,
  codebases,
  collections,
  value,
  onChange,
}: ScopePickerProps) {
  const groups: { group: string; items: Option[] }[] = [
    {
      group: 'Projects',
      items: projects.map((item) =>
        option('project')({ ...item, mode: item.effectiveMode }),
      ),
    },
    {
      group: 'Repositories',
      items: codebases.map((item) =>
        option('source')({ ...item, mode: item.privacyMode }),
      ),
    },
    {
      group: 'Document collections',
      items: collections.map((item) =>
        option('source')({ ...item, mode: item.privacyMode }),
      ),
    },
  ].filter((group) => group.items.length > 0);

  return (
    <NativeSelect
      label="Ask about"
      leftSection={<IconTarget size={16} />}
      value={value ? encode(value) : ''}
      onChange={(event) => onChange(decode(event.currentTarget.value))}
      data={[
        { value: '', label: 'Choose a project, repository, or collection' },
        ...groups,
      ]}
    />
  );
}
