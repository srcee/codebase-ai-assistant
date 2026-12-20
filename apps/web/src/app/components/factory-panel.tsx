import {
  Alert,
  Badge,
  Button,
  Group,
  Select,
  Stack,
  Tabs,
  Text,
  TextInput,
  Title,
} from '@mantine/core';
import { IconAlertCircle } from '@tabler/icons-react';
import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  type FactoryHost,
  type FactoryProject,
  FactoryApiError,
  getFactoryHosts,
  getFactoryProjects,
  linkFactoryProject,
  unlinkFactoryProject,
} from '../api/factory';
import { errorMessage } from '../api/http';
import { FactorySettingsForm } from './factory-settings-form';
import { FactoryWorkspace } from './factory-workspace';

interface FactoryPanelProps {
  projectId: string;
}

export function FactoryPanel({ projectId }: FactoryPanelProps) {
  const [hosts, setHosts] = useState<FactoryHost[]>([]);
  const [project, setProject] = useState<FactoryProject | null>(null);
  const [hostId, setHostId] = useState<string | null>(null);
  const [owner, setOwner] = useState('');
  const [repo, setRepo] = useState('');
  const [baseBranch, setBaseBranch] = useState('main');
  const [label, setLabel] = useState('factory');
  const [linkStatus, setLinkStatus] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [availableHosts, linkedProjects] = await Promise.all([
        getFactoryHosts(),
        getFactoryProjects(),
      ]);
      setHosts(availableHosts);
      const selected =
        linkedProjects.find((item) => item.projectId === projectId) ?? null;
      setProject(selected);
      if (selected?.repository) {
        setHostId(selected.repository.hostId);
        setOwner(selected.repository.owner);
        setRepo(selected.repository.repo);
        setBaseBranch(selected.repository.baseBranch);
        setLabel(selected.repository.label);
        setLinkStatus(
          `${selected.repository.tokenConfigured ? 'token configured' : 'token missing'} · repository readable`,
        );
      } else {
        setLinkStatus(null);
      }
      setError(null);
    } catch (caught) {
      if (caught instanceof FactoryApiError && caught.status === 403) {
        setProject({
          projectId,
          name: null,
          status: 'project-not-public',
          repository: null,
        });
        setLinkStatus(null);
      }
      setError(errorMessage(caught));
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (!hostId) return;
    setSaving(true);
    try {
      const result = await linkFactoryProject(projectId, {
        hostId,
        owner: owner.trim(),
        repo: repo.trim(),
        baseBranch: baseBranch.trim(),
        label: label.trim(),
      });
      setLinkStatus(
        `${result.tokenConfigured ? 'token configured' : 'token missing'} · ${result.repositoryReadable ? 'repository readable' : 'repository unavailable'}`,
      );
      setError(null);
      await refresh();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setSaving(false);
    }
  };

  const unlink = async () => {
    try {
      await unlinkFactoryProject(projectId);
      setProject(null);
      setLinkStatus(null);
      setError(null);
    } catch (caught) {
      setError(errorMessage(caught));
    }
  };

  if (loading) return <Text size="sm">Loading Eddie…</Text>;
  if (error && !project) {
    return (
      <Alert
        color="yellow"
        icon={<IconAlertCircle />}
        title="Eddie unavailable"
      >
        {error}
      </Alert>
    );
  }
  if (project?.status === 'project-not-public') {
    return (
      <Alert color="yellow" icon={<IconAlertCircle />}>
        This project is no longer public. Eddie has stopped accessing it.
      </Alert>
    );
  }

  const linked = project?.repository ?? null;
  const repositoryForm = (
    <section>
      <Title order={3} size="h5" mb="xs">
        Repository settings
      </Title>
      <form
        aria-label="Link factory repository"
        onSubmit={(event) => void save(event)}
      >
        <Stack gap="sm">
          <Select
            label="GitHub host"
            data={hosts.map((host) => ({
              value: host.id,
              label: `${host.label}${host.tokenConfigured ? '' : ' (token not configured)'}`,
              disabled: !host.tokenConfigured,
            }))}
            value={hostId}
            onChange={setHostId}
            required
          />
          <Group grow align="flex-start">
            <TextInput
              label="Owner"
              value={owner}
              onChange={(event) => setOwner(event.currentTarget.value)}
              required
            />
            <TextInput
              label="Repository"
              value={repo}
              onChange={(event) => setRepo(event.currentTarget.value)}
              required
            />
          </Group>
          <Group grow align="flex-start">
            <TextInput
              label="Base branch"
              value={baseBranch}
              onChange={(event) => setBaseBranch(event.currentTarget.value)}
              required
            />
            <TextInput
              label="Issue label"
              value={label}
              onChange={(event) => setLabel(event.currentTarget.value)}
              required
            />
          </Group>
          <Group>
            <Button type="submit" loading={saving} disabled={!hostId}>
              {linked ? 'Save repository' : 'Link repository'}
            </Button>
            {linked && (
              <Button variant="default" onClick={() => void unlink()}>
                Unlink
              </Button>
            )}
          </Group>
        </Stack>
      </form>
    </section>
  );

  return (
    <Stack gap="lg" aria-label="Software factory">
      {error && (
        <Alert
          color="yellow"
          icon={<IconAlertCircle />}
          title="Eddie unavailable"
        >
          {error}
        </Alert>
      )}
      {!error && linkStatus && (
        <Badge color="green" variant="light">
          {linkStatus}
        </Badge>
      )}
      {linked ? (
        <Tabs defaultValue="board" keepMounted={false}>
          <Tabs.List>
            <Tabs.Tab value="board">Board</Tabs.Tab>
            <Tabs.Tab value="settings">Settings</Tabs.Tab>
          </Tabs.List>
          <Tabs.Panel value="board" pt="md">
            <FactoryWorkspace projectId={projectId} issueLabel={linked.label} />
          </Tabs.Panel>
          <Tabs.Panel value="settings" pt="md">
            <Stack gap="xl">
              {repositoryForm}
              <FactorySettingsForm projectId={projectId} />
            </Stack>
          </Tabs.Panel>
        </Tabs>
      ) : (
        repositoryForm
      )}
    </Stack>
  );
}
