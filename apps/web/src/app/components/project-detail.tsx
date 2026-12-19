import type {
  CodebaseResponse,
  DocumentCollectionResponse,
  ProjectResponse,
  ProjectSyncResponse,
  UploadLimits,
} from '@codebase-ai/contracts';
import {
  Alert,
  Badge,
  Button,
  Group,
  Menu,
  Modal,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import {
  IconAlertCircle,
  IconArrowLeft,
  IconChevronDown,
  IconCloudUpload,
  IconFolderPlus,
  IconMessageCircle,
  IconPlus,
  IconRefresh,
} from '@tabler/icons-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { deleteResource, errorMessage, sendJson } from '../api/http';
import { projectStatus } from '../utils/project-status';
import { AddUploadSourceForm } from './add-upload-source-form';
import { ConfirmButton } from './confirm-button';
import { FolderPicker } from './folder-picker';
import { PrivacyBadge } from './privacy-badge';
import { PrivacyControl } from './privacy-control';
import { ProjectActivity } from './project-activity';
import { SourceCard } from './source-card';
import { FactoryPanel } from './factory-panel';
import classes from './projects-view.module.css';

interface ProjectDetailProps {
  project: ProjectResponse;
  codebases: CodebaseResponse[];
  collections: DocumentCollectionResponse[];
  /** Null while the setting is loading. */
  sharingEnabled: boolean | null;
  uploadLimits: UploadLimits;
  onBack: () => void;
  onAskInChat: (id: string) => void;
  onChanged: () => void;
  onDeleted: (id: string) => void;
}

type Tab = 'sources' | 'activity' | 'settings' | 'factory';

export function ProjectDetail({
  project,
  codebases,
  collections,
  sharingEnabled,
  uploadLimits,
  onBack,
  onAskInChat,
  onChanged,
  onDeleted,
}: ProjectDetailProps) {
  const [tab, setTab] = useState<Tab>('sources');
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [reindexing, setReindexing] = useState(false);
  const [reindexTick, setReindexTick] = useState(0);
  const sources = [...codebases, ...collections];
  const linkedCount = sources.filter(
    (source) => source.origin === 'folder',
  ).length;
  const status = projectStatus(sources.map((source) => source.status));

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

  const remove = async () => {
    try {
      await deleteResource(`/projects/${project.id}`);
      onDeleted(project.id);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  return (
    <Stack gap="md" component="section" aria-label={project.name}>
      <Button
        variant="subtle"
        color="gray"
        size="compact-sm"
        className={classes.back}
        aria-label="Back to projects"
        leftSection={<IconArrowLeft size={14} />}
        onClick={onBack}
      >
        All projects
      </Button>
      <Group justify="space-between" align="flex-start" gap="sm">
        <Stack gap={4} className={classes.identity}>
          <Group gap="sm">
            <Title order={2} size="h3">
              {project.name}
            </Title>
            <PrivacyBadge mode={project.privacyMode} />
            <Badge variant="light" color={status.color}>
              {status.label}
            </Badge>
          </Group>
          {project.description && (
            <Text size="sm" c="dimmed">
              {project.description}
            </Text>
          )}
        </Stack>
        <Group gap="xs" wrap="nowrap">
          <Button
            variant="light"
            size="xs"
            aria-label={`Ask in chat about ${project.name}`}
            leftSection={<IconMessageCircle size={14} />}
            onClick={() => onAskInChat(project.id)}
          >
            Ask in chat
          </Button>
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
        </Group>
      </Group>
      {error && (
        <Alert role="alert" color="red" icon={<IconAlertCircle />}>
          {error}
        </Alert>
      )}
      <Tabs
        value={tab}
        onChange={(value) => setTab(value as Tab)}
        keepMounted={false}
      >
        <Tabs.List>
          <Tabs.Tab value="sources">Sources</Tabs.Tab>
          <Tabs.Tab value="activity">Activity</Tabs.Tab>
          <Tabs.Tab value="settings">Settings</Tabs.Tab>
          {project.privacyMode === 'shareable' && (
            <Tabs.Tab value="factory">Eddie</Tabs.Tab>
          )}
        </Tabs.List>

        <Tabs.Panel value="sources" pt="md">
          <Stack gap="lg">
            <Group justify="flex-end">
              <Menu position="bottom-end">
                <Menu.Target>
                  <Button
                    size="xs"
                    aria-label={`Add source to ${project.name}`}
                    leftSection={<IconPlus size={14} />}
                    rightSection={<IconChevronDown size={14} />}
                  >
                    Add source
                  </Button>
                </Menu.Target>
                <Menu.Dropdown>
                  <Menu.Item
                    leftSection={<IconFolderPlus size={14} />}
                    onClick={() => setPicking(true)}
                  >
                    Link a folder
                  </Menu.Item>
                  <Menu.Item
                    leftSection={<IconCloudUpload size={14} />}
                    onClick={() => setUploading(true)}
                  >
                    Upload files
                  </Menu.Item>
                </Menu.Dropdown>
              </Menu>
            </Group>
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
          </Stack>
        </Tabs.Panel>

        <Tabs.Panel value="activity" pt="md">
          <ProjectActivity
            sources={sources.map(({ id, name, status: sourceStatus }) => ({
              id,
              name,
              status: sourceStatus,
            }))}
          />
        </Tabs.Panel>

        <Tabs.Panel value="settings" pt="md">
          <Stack gap="lg">
            <RenameForm project={project} onChanged={onChanged} />
            <PrivacyControl
              id={project.id}
              name={project.name}
              privacyMode={project.privacyMode}
              sharingEnabled={sharingEnabled}
              onChanged={onChanged}
            />
            <div>
              <Title order={3} size="h5" mb="xs">
                Delete project
              </Title>
              <Text size="sm" c="dimmed" mb="xs">
                Removes the project with all its sources and their index.
              </Text>
              <ConfirmButton
                label={`Delete project ${project.name}`}
                onConfirm={() => void remove()}
              />
            </div>
          </Stack>
        </Tabs.Panel>
        {project.privacyMode === 'shareable' && (
          <Tabs.Panel value="factory" pt="md">
            <FactoryPanel projectId={project.id} />
          </Tabs.Panel>
        )}
      </Tabs>

      <FolderPicker
        projectId={project.id}
        projectName={project.name}
        opened={picking}
        onClose={() => setPicking(false)}
        onAdded={onChanged}
      />
      <Modal
        opened={uploading}
        onClose={() => setUploading(false)}
        title={`Upload files to ${project.name}`}
      >
        <AddUploadSourceForm
          projectId={project.id}
          onAdded={() => {
            setUploading(false);
            onChanged();
          }}
        />
      </Modal>
    </Stack>
  );
}

function RenameForm({
  project,
  onChanged,
}: {
  project: ProjectResponse;
  onChanged: () => void;
}) {
  const [name, setName] = useState(project.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rename = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await sendJson<ProjectResponse>('PATCH', `/projects/${project.id}`, {
        name: name.trim(),
      });
      setError(null);
      onChanged();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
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
          className={classes.name}
        />
        <Button
          type="submit"
          loading={busy}
          disabled={!name.trim() || name.trim() === project.name}
        >
          Save name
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
