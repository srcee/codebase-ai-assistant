import type {
  CodebaseResponse,
  DocumentCollectionResponse,
  ProjectResponse,
  UploadLimits,
} from '@codebase-ai/contracts';
import {
  Alert,
  Button,
  Group,
  Paper,
  SimpleGrid,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconAlertCircle, IconPlus } from '@tabler/icons-react';
import { useState, type FormEvent } from 'react';
import { errorMessage, sendJson } from '../api/http';
import { ProjectDetail } from './project-detail';
import { ProjectSummaryCard } from './project-summary-card';
import classes from './projects-view.module.css';

interface ProjectsViewProps {
  projects: ProjectResponse[];
  codebases: CodebaseResponse[];
  collections: DocumentCollectionResponse[];
  /** Null while the setting is loading. */
  sharingEnabled: boolean | null;
  uploadLimits: UploadLimits;
  /** The project whose details are open; null shows the overview. */
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onAskInChat: (id: string) => void;
  onChanged: () => void;
  onDeleted: (id: string) => void;
}

function CreateProjectForm({
  onCreated,
}: {
  onCreated: (project: ProjectResponse) => void;
}) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const created = await sendJson<ProjectResponse>('POST', '/projects', {
        name: name.trim(),
      });
      setName('');
      setError(null);
      onCreated(created);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      aria-label="Create a project"
      onSubmit={(event) => void submit(event)}
    >
      <Group align="flex-end" gap="sm">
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
          disabled={!name.trim()}
          leftSection={<IconPlus size={16} />}
        >
          Create project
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

export function ProjectsView({
  projects,
  codebases,
  collections,
  sharingEnabled,
  uploadLimits,
  selectedId,
  onSelect,
  onAskInChat,
  onChanged,
  onDeleted,
}: ProjectsViewProps) {
  const sourcesOf = (project: ProjectResponse) => ({
    codebases: codebases.filter(
      (codebase) => codebase.projectId === project.id,
    ),
    collections: collections.filter(
      (collection) => collection.projectId === project.id,
    ),
  });

  // A project that is not listed (yet, or any more) falls back to the overview.
  const selected = projects.find((project) => project.id === selectedId);
  if (selected) {
    return (
      <ProjectDetail
        project={selected}
        {...sourcesOf(selected)}
        sharingEnabled={sharingEnabled}
        uploadLimits={uploadLimits}
        onBack={() => onSelect(null)}
        onAskInChat={onAskInChat}
        onChanged={onChanged}
        onDeleted={onDeleted}
      />
    );
  }

  return (
    <Stack gap="lg">
      <Paper withBorder p="md" className={classes.formPanel}>
        <CreateProjectForm
          onCreated={(created) => {
            onChanged();
            onSelect(created.id);
          }}
        />
      </Paper>
      {projects.length === 0 && (
        <Paper withBorder p="lg" className={classes.empty}>
          <Text size="sm" c="dimmed" ta="center">
            No projects yet. A project groups the repositories and documentation
            you ask about together.
          </Text>
        </Paper>
      )}
      <SimpleGrid
        component="ul"
        cols={{ base: 1, sm: 2, lg: 3 }}
        spacing="md"
        className={classes.grid}
        aria-label="Projects"
      >
        {projects.map((project) => (
          <li key={project.id} aria-label={project.name}>
            <ProjectSummaryCard
              project={project}
              {...sourcesOf(project)}
              onOpen={() => onSelect(project.id)}
            />
          </li>
        ))}
      </SimpleGrid>
    </Stack>
  );
}
