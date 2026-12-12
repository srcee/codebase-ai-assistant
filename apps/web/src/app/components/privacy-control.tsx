import type { PrivacyMode } from '@codebase-ai/contracts';
import {
  Alert,
  Button,
  Group,
  Modal,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconAlertCircle, IconLock, IconWorld } from '@tabler/icons-react';
import { useState } from 'react';
import { errorMessage } from '../api/http';
import { setPrivacyMode } from '../api/privacy';
import { SHARING_DISABLED_HINT } from '../utils/privacy-labels';

interface PrivacyControlProps {
  id: string;
  name: string;
  privacyMode: PrivacyMode;
  /** Null while the setting is loading. */
  sharingEnabled: boolean | null;
  onChanged: () => void;
}

export function PrivacyControl({
  id,
  name,
  privacyMode,
  sharingEnabled,
  onChanged,
}: PrivacyControlProps) {
  const [opened, setOpened] = useState(false);
  const [confirmName, setConfirmName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isPublic = privacyMode === 'shareable';

  const close = () => {
    setOpened(false);
    setConfirmName('');
    setError(null);
  };

  const change = async (request: Parameters<typeof setPrivacyMode>[1]) => {
    setBusy(true);
    setError(null);
    try {
      await setPrivacyMode(id, request);
      close();
      onChanged();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Stack gap="xs">
      <Group justify="space-between" align="center" gap="sm">
        <Text size="xs" c="dimmed">
          {isPublic
            ? [
                sharingEnabled === false && SHARING_DISABLED_HINT,
                'Making it private does not recall content already shared.',
              ]
                .filter(Boolean)
                .join(' ')
            : 'Only on this machine.'}
        </Text>
        {isPublic ? (
          <Button
            variant="light"
            size="xs"
            aria-label={`Make ${name} private`}
            loading={busy}
            leftSection={<IconLock size={14} />}
            onClick={() => void change({ mode: 'local' })}
          >
            Make private
          </Button>
        ) : (
          <Button
            variant="light"
            size="xs"
            color="orange"
            aria-label={`Make ${name} public`}
            leftSection={<IconWorld size={14} />}
            onClick={() => setOpened(true)}
          >
            Make public
          </Button>
        )}
      </Group>
      {isPublic && error && (
        <Alert role="alert" color="red" icon={<IconAlertCircle />}>
          {error}
        </Alert>
      )}
      <Modal opened={opened} onClose={close} title={`Make ${name} public`}>
        <Stack gap="md">
          <Text size="sm">
            Content from the sources of this project may be sent to external
            clients you connect, such as coding agents, when they search it.
            Embeddings stay on this machine.
          </Text>
          {sharingEnabled === false && (
            <Alert color="yellow" icon={<IconAlertCircle />}>
              {SHARING_DISABLED_HINT} Nothing is shared until
              EXTERNAL_DISCLOSURE_ENABLED is set to true.
            </Alert>
          )}
          {sharingEnabled === true && (
            <Text size="sm" c="dimmed">
              Sharing is enabled on this machine, so this project becomes
              available to external clients right away.
            </Text>
          )}
          <TextInput
            label="Type the project name to confirm"
            description={name}
            value={confirmName}
            onChange={(event) => setConfirmName(event.currentTarget.value)}
            data-autofocus
          />
          {error && (
            <Alert role="alert" color="red" icon={<IconAlertCircle />}>
              {error}
            </Alert>
          )}
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button
              color="orange"
              loading={busy}
              disabled={confirmName !== name}
              onClick={() => void change({ mode: 'shareable', confirmName })}
            >
              Make public
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
