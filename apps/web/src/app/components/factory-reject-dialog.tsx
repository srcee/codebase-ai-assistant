import { Button, Group, Modal, Stack, TextInput } from '@mantine/core';
import { useState, type FormEvent } from 'react';
import { type FactoryJob, rejectFactoryJob } from '../api/factory';
import { errorMessage } from '../api/http';

interface FactoryRejectDialogProps {
  job: Pick<FactoryJob, 'id' | 'issueNumber'> | null;
  onClose: () => void;
  onRejected: () => Promise<void> | void;
  onError: (message: string) => void;
}

/** Rejecting a job always asks for a reason. */
export function FactoryRejectDialog({
  job,
  onClose,
  onRejected,
  onError,
}: FactoryRejectDialogProps) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    setReason('');
    onClose();
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!job || reason.trim().length === 0) return;
    setBusy(true);
    try {
      await rejectFactoryJob(job.id, reason.trim());
      close();
      await onRejected();
    } catch (caught) {
      onError(errorMessage(caught));
      close();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      opened={job !== null}
      onClose={close}
      title={job ? `Reject issue #${job.issueNumber}` : 'Reject'}
    >
      <form aria-label="Reject job" onSubmit={(event) => void submit(event)}>
        <Stack gap="sm">
          <TextInput
            label="Reason"
            withAsterisk={false}
            value={reason}
            onChange={(event) => setReason(event.currentTarget.value)}
            maxLength={500}
            data-autofocus
          />
          <Group justify="flex-end">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button
              type="submit"
              color="red"
              loading={busy}
              disabled={reason.trim().length === 0}
            >
              Reject job
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
