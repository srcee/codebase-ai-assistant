import type {
  AddUploadedSourceRequest,
  CodebaseResponse,
  DocumentCollectionResponse,
  SourceKind,
} from '@codebase-ai/contracts';
import {
  Alert,
  Button,
  Group,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconAlertCircle, IconPlus } from '@tabler/icons-react';
import { useState, type FormEvent } from 'react';
import { errorMessage, sendJson } from '../api/http';

const KINDS = [
  { value: 'code_repository', label: 'Code' },
  { value: 'document_collection', label: 'Documentation' },
];

interface AddUploadSourceFormProps {
  projectId: string;
  onAdded: () => void;
}

/** Creates an empty upload source; its files are added on its card. */
export function AddUploadSourceForm({
  projectId,
  onAdded,
}: AddUploadSourceFormProps) {
  const [kind, setKind] = useState<SourceKind>('code_repository');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const body: AddUploadedSourceRequest = {
        kind,
        origin: 'upload',
        name: name.trim(),
      };
      await sendJson<CodebaseResponse | DocumentCollectionResponse>(
        'POST',
        `/projects/${projectId}/sources`,
        body,
      );
      setName('');
      setError(null);
      onAdded();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      aria-label="Add an upload source"
      onSubmit={(event) => void submit(event)}
    >
      <Text fw={600} size="sm" mb="sm">
        Add an upload source
      </Text>
      <Stack gap="sm">
        <SegmentedControl
          aria-label="What you will upload"
          value={kind}
          onChange={(value) => setKind(value as SourceKind)}
          data={KINDS}
        />
        <Group align="flex-end" gap="sm">
          <TextInput
            label="Upload source name"
            value={name}
            required
            withAsterisk={false}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          <Button
            type="submit"
            loading={busy}
            disabled={!name.trim()}
            leftSection={<IconPlus size={16} />}
          >
            Add upload source
          </Button>
        </Group>
      </Stack>
      {error && (
        <Alert role="alert" color="red" mt="sm" icon={<IconAlertCircle />}>
          {error}
        </Alert>
      )}
    </form>
  );
}
