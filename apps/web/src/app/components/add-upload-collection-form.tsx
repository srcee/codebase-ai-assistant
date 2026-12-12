import type {
  CreateUploadCollectionRequest,
  DocumentCollectionResponse,
} from '@codebase-ai/contracts';
import { Alert, Button, Group, Text, TextInput } from '@mantine/core';
import { IconAlertCircle, IconPlus } from '@tabler/icons-react';
import { useState, type FormEvent } from 'react';
import { errorMessage, sendJson } from '../api/http';
import classes from './register-form.module.css';

interface AddUploadCollectionFormProps {
  projectId: string;
  onAdded: () => void;
}

/** Creates an empty upload collection; its files are added on its card. */
export function AddUploadCollectionForm({
  projectId,
  onAdded,
}: AddUploadCollectionFormProps) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const body: CreateUploadCollectionRequest = {
        projectId,
        name: name.trim(),
        origin: 'upload',
      };
      await sendJson<DocumentCollectionResponse>(
        'POST',
        '/document-collections',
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
      aria-label="Add an upload collection"
      onSubmit={(event) => void submit(event)}
    >
      <Text fw={600} size="sm" mb="sm">
        Add an upload collection
      </Text>
      <Group align="flex-end" gap="sm">
        <TextInput
          label="Collection name"
          value={name}
          required
          withAsterisk={false}
          onChange={(event) => setName(event.currentTarget.value)}
          className={classes.narrow}
        />
        <Button
          type="submit"
          loading={busy}
          disabled={!name.trim()}
          leftSection={<IconPlus size={16} />}
        >
          Add collection
        </Button>
      </Group>
      {error && (
        <Alert role="alert" color="red" mt="sm" icon={<IconAlertCircle />}>
          {error}
        </Alert>
      )}
    </form>
  );
}
