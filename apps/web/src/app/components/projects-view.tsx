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
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import { IconAlertCircle, IconPlus } from '@tabler/icons-react';
import { useState, type FormEvent } from 'react';
import { errorMessage, sendJson } from '../api/http';
import { ProjectCard } from './project-card';
import classes from './projects-view.module.css';

interface ProjectsViewProps {
  projects: ProjectResponse[];
  codebases: CodebaseResponse[];
  collections: DocumentCollectionResponse[];
  /** Null while the setting is loading. */
  sharingEnabled: boolean | null;
  uploadLimits: UploadLimits;
  onChanged: () => void;
  onDeleted: (id: string) => void;
}

function CreateProjectForm({ onCreated }: { onCreated: () => void }) {
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await sendJson<ProjectResponse>('POST', '/projects', {
        name: name.trim(),
      });
      setName('');
      setError(null);
      onCreated();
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
  onChanged,
  onDeleted,
}: ProjectsViewProps) {
  return (
    <Stack gap="lg">
      <Paper withBorder p="md" className={classes.formPanel}>
        <CreateProjectForm onCreated={onChanged} />
      </Paper>
      {projects.length === 0 && (
        <Paper withBorder p="lg" className={classes.empty}>
          <Text size="sm" c="dimmed" ta="center">
            No projects yet. A project groups the repositories and documentation
            you ask about together.
          </Text>
        </Paper>
      )}
      <ul className={classes.list} aria-label="Projects">
        {projects.map((project) => (
          <ProjectCard
            key={project.id}
            project={project}
            codebases={codebases.filter(
              (codebase) => codebase.projectId === project.id,
            )}
            collections={collections.filter(
              (collection) => collection.projectId === project.id,
            )}
            sharingEnabled={sharingEnabled}
            uploadLimits={uploadLimits}
            onChanged={onChanged}
            onDeleted={onDeleted}
          />
        ))}
      </ul>
    </Stack>
  );
}
