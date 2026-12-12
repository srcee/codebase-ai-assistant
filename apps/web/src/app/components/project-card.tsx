import type {
  CodebaseResponse,
  DocumentCollectionResponse,
  ProjectResponse,
  UploadLimits,
  ProjectSyncResponse,
} from '@codebase-ai/contracts';
import {
  Alert,
  Button,
  Card,
  Group,
  Stack,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import {
  IconAlertCircle,
  IconFolderPlus,
  IconPencil,
  IconRefresh,
} from '@tabler/icons-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { deleteResource, errorMessage, sendJson } from '../api/http';
import { AddUploadSourceForm } from './add-upload-source-form';
import { ConfirmButton } from './confirm-button';
import { FolderPicker } from './folder-picker';
import { PrivacyBadge } from './privacy-badge';
import { PrivacyControl } from './privacy-control';
import { SourceCard } from './source-card';
import classes from './projects-view.module.css';

interface ProjectCardProps {
  project: ProjectResponse;
  codebases: CodebaseResponse[];
  collections: DocumentCollectionResponse[];
  /** Null while the setting is loading. */
  sharingEnabled: boolean | null;
  uploadLimits: UploadLimits;
  onChanged: () => void;
  onDeleted: (id: string) => void;
}

export function ProjectCard({
  project,
  codebases,
  collections,
  sharingEnabled,
  uploadLimits,
  onChanged,
  onDeleted,
}: ProjectCardProps) {
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(project.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [reindexTick, setReindexTick] = useState(0);
  const linkedCount = [...codebases, ...collections].filter(
    (source) => source.origin === 'folder',
  ).length;

  const reindexAll = async () => {
    setReindexing(true);
    try {
      await sendJson<ProjectSyncResponse>(
        'POST',
        `/projects/${project.id}/index`,
      );
      setError(null);
      setReindexTick((tick) => tick + 1);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setReindexing(false);
    }
  };

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await sendJson<ProjectResponse>('PATCH', `/projects/${project.id}`, {
        name: name.trim(),
      });
      setRenaming(false);
      setError(null);
      onChanged();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    try {
      await deleteResource(`/projects/${project.id}`);
      onDeleted(project.id);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  return (
    <Card component="li" withBorder padding="md" aria-label={project.name}>
      <Group justify="space-between" align="flex-start" gap="sm">
        {renaming ? (
          <form
            aria-label={`Rename ${project.name}`}
            onSubmit={(event) => void rename(event)}
          >
            <Group align="flex-end" gap="xs">
              <TextInput
                label="Project name"
                value={name}
                required
                withAsterisk={false}
                onChange={(event) => setName(event.currentTarget.value)}
              />
              <Button type="submit" loading={busy} disabled={!name.trim()}>
                Save name
              </Button>
              <Button
                variant="default"
                onClick={() => {
                  setRenaming(false);
                  setName(project.name);
                }}
              >
                Cancel
              </Button>
            </Group>
          </form>
        ) : (
          <Group gap="sm" className={classes.identity}>
            <Title order={2} size="h3">
              {project.name}
            </Title>
            <PrivacyBadge mode={project.privacyMode} />
          </Group>
        )}
        <Group gap="xs" wrap="nowrap">
          <Button
            variant="light"
            size="xs"
            aria-label={`Re-index project ${project.name}`}
            disabled={linkedCount === 0}
            loading={reindexing}
            leftSection={<IconRefresh size={14} />}
            onClick={() => void reindexAll()}
          >
            Re-index
          </Button>
          {!renaming && (
            <Button
              variant="light"
              size="xs"
              aria-label={`Rename ${project.name}`}
              leftSection={<IconPencil size={14} />}
              onClick={() => setRenaming(true)}
            >
              Rename
            </Button>
          )}
          <ConfirmButton
            label={`Delete project ${project.name}`}
            onConfirm={() => void remove()}
          />
        </Group>
      </Group>
      {project.description && (
        <Text size="sm" c="dimmed" mt={4}>
          {project.description}
        </Text>
      )}
      {error && (
        <Alert role="alert" color="red" mt="sm" icon={<IconAlertCircle />}>
          {error}
        </Alert>
      )}
      <Card.Section withBorder inheritPadding py="sm" mt="md">
        <PrivacyControl
          id={project.id}
          name={project.name}
          privacyMode={project.privacyMode}
          sharingEnabled={sharingEnabled}
          onChanged={onChanged}
        />
      </Card.Section>
      <Stack gap="lg" mt="md">
        <SourceGroup
          title="Code"
          label={`Code of ${project.name}`}
          empty="No repositories yet."
        >
          {codebases.map((codebase) => (
            <SourceCard
              key={codebase.id}
              source={{ kind: 'codebase', id: codebase.id }}
              name={codebase.name}
              relativePath={codebase.relativePath}
              status={codebase.status}
              origin={codebase.origin}
              uploadLimits={uploadLimits}
              refreshSignal={reindexTick}
              onChanged={onChanged}
              onDeleted={onChanged}
            />
          ))}
        </SourceGroup>
        <SourceGroup
          title="Documentation"
          label={`Documentation of ${project.name}`}
          empty="No documentation yet."
        >
          {collections.map((collection) => (
            <SourceCard
              key={collection.id}
              source={{ kind: 'collection', id: collection.id }}
              name={collection.name}
              relativePath={collection.relativePath}
              status={collection.status}
              origin={collection.origin}
              uploadLimits={uploadLimits}
              refreshSignal={reindexTick}
              onChanged={onChanged}
              onDeleted={onChanged}
            />
          ))}
        </SourceGroup>
        <Stack gap="md" className={classes.formPanel} p="md">
          <Group gap="xs">
            <Button
              variant="light"
              leftSection={<IconFolderPlus size={16} />}
              aria-label={`Add folder to ${project.name}`}
              onClick={() => setPicking(true)}
            >
              Add folder
            </Button>
          </Group>
          <AddUploadSourceForm projectId={project.id} onAdded={onChanged} />
        </Stack>
      </Stack>
      <FolderPicker
        projectId={project.id}
        projectName={project.name}
        opened={picking}
        onClose={() => setPicking(false)}
        onAdded={onChanged}
      />
    </Card>
  );
}

interface SourceGroupProps {
  title: string;
  label: string;
  empty: string;
  children: ReactNode[];
}

function SourceGroup({ title, label, empty, children }: SourceGroupProps) {
  return (
    <div>
      <Title order={3} size="h5" mb="xs">
        {title}
      </Title>
      {children.length === 0 ? (
        <Text size="sm" c="dimmed">
          {empty}
        </Text>
      ) : (
        <ul className={classes.list} aria-label={label}>
          {children}
        </ul>
      )}
    </div>
  );
}
