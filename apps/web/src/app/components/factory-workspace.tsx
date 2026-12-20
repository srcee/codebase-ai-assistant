import { Alert, Stack, Text } from '@mantine/core';
import { IconAlertCircle } from '@tabler/icons-react';
import { useState } from 'react';
import { useFactoryBoard } from '../hooks/use-factory-board';
import { FactoryBoard } from './factory-board';
import { FactoryJobPage } from './factory-job-page';

interface FactoryWorkspaceProps {
  projectId: string;
  issueLabel: string;
}

/** The board of a linked project, or one job's page. */
export function FactoryWorkspace({
  projectId,
  issueLabel,
}: FactoryWorkspaceProps) {
  const board = useFactoryBoard(projectId);
  const [openJobId, setOpenJobId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const error = actionError ?? board.error;

  if (openJobId) {
    return (
      <FactoryJobPage
        jobId={openJobId}
        onBack={() => {
          setOpenJobId(null);
          void board.refresh();
        }}
      />
    );
  }

  if (board.notPublic) {
    return (
      <Alert color="yellow" icon={<IconAlertCircle />}>
        This project is no longer public. Eddie has stopped accessing it.
      </Alert>
    );
  }

  return (
    <Stack gap="sm">
      {error && (
        <Alert
          color="yellow"
          icon={<IconAlertCircle />}
          title="Eddie unavailable"
        >
          {error}
        </Alert>
      )}
      {board.loading ? (
        <Text size="sm">Loading board…</Text>
      ) : (
        <FactoryBoard
          projectId={projectId}
          issues={board.issues}
          jobs={board.jobs}
          onOpenJob={setOpenJobId}
          onChanged={async () => {
            setActionError(null);
            await board.refresh();
          }}
          onError={setActionError}
        />
      )}
      {!board.loading && board.issues.length === 0 && (
        <Text size="sm" c="dimmed">
          No open issues with the <strong>{issueLabel}</strong> label.
        </Text>
      )}
    </Stack>
  );
}
