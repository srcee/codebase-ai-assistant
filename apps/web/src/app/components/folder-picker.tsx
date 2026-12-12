import type {
  FolderEntry,
  FolderRoot,
  SourceKind,
} from '@codebase-ai/contracts';
import {
  Alert,
  Badge,
  Button,
  Group,
  Loader,
  Modal,
  NativeSelect,
  SegmentedControl,
  Stack,
  Text,
  TextInput,
} from '@mantine/core';
import {
  IconAlertCircle,
  IconFolder,
  IconFolderPlus,
} from '@tabler/icons-react';
import { useEffect, useState } from 'react';
import { errorMessage } from '../api/http';
import { getFolderRoots, linkFolder, listFolders } from '../api/folders';

interface FolderPickerProps {
  projectId: string;
  projectName: string;
  opened: boolean;
  onClose: () => void;
  onAdded: () => void;
}

interface Chosen {
  path: string;
  containsGit: boolean;
}

const KINDS = [
  { value: 'code_repository', label: 'Code' },
  { value: 'document_collection', label: 'Documentation' },
];

const lastSegment = (path: string): string => path.split('/').pop() ?? '';

/** Picks a folder under an allowed root, then asks for the kind and an optional name; no path is typed. */
export function FolderPicker({
  projectId,
  projectName,
  opened,
  onClose,
  onAdded,
}: FolderPickerProps) {
  const [roots, setRoots] = useState<FolderRoot[]>([]);
  const [root, setRoot] = useState('');
  const [path, setPath] = useState('');
  const [folders, setFolders] = useState<FolderEntry[]>([]);
  const [truncated, setTruncated] = useState(false);
  const [loading, setLoading] = useState(false);
  const [chosen, setChosen] = useState<Chosen | null>(null);
  const [kind, setKind] = useState<SourceKind>('code_repository');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Whether the folder open now holds a .git directory, known from the listing of its parent.
  const [openContainsGit, setOpenContainsGit] = useState(false);

  useEffect(() => {
    if (!opened) return;
    let cancelled = false;
    getFolderRoots()
      .then(({ roots: loaded }) => {
        if (cancelled) return;
        setRoots(loaded);
        setRoot((current) => current || (loaded[0]?.id ?? ''));
      })
      .catch((caught) => !cancelled && setError(errorMessage(caught)));
    return () => {
      cancelled = true;
    };
  }, [opened]);

  useEffect(() => {
    if (!opened || !root) return;
    let cancelled = false;
    setLoading(true);
    listFolders(root, path)
      .then((listing) => {
        if (cancelled) return;
        setFolders(listing.folders);
        setTruncated(listing.truncated);
        setError(null);
      })
      .catch((caught) => !cancelled && setError(errorMessage(caught)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [opened, root, path]);

  const reset = () => {
    setPath('');
    setChosen(null);
    setName('');
    setKind('code_repository');
    setError(null);
  };

  const close = () => {
    reset();
    onClose();
  };

  const open = (folder: FolderEntry) => {
    setPath(path ? `${path}/${folder.name}` : folder.name);
    setOpenContainsGit(folder.containsGit);
  };

  const goTo = (segments: string[]) => {
    setPath(segments.join('/'));
    setOpenContainsGit(false);
  };

  const choose = () => {
    setChosen({ path, containsGit: openContainsGit });
    setKind(openContainsGit ? 'code_repository' : 'document_collection');
    setError(null);
  };

  const add = async () => {
    if (!chosen) return;
    setBusy(true);
    try {
      await linkFolder(projectId, {
        kind,
        root,
        path: chosen.path,
        ...(name.trim() ? { name: name.trim() } : {}),
      });
      close();
      onAdded();
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  };

  const rootLabel = roots.find((item) => item.id === root)?.label ?? '';
  const segments = path ? path.split('/') : [];

  return (
    <Modal
      opened={opened}
      onClose={close}
      title={`Add a folder to ${projectName}`}
      size="lg"
    >
      {chosen ? (
        <Stack gap="md">
          <Text size="sm">
            Folder:{' '}
            <Text span ff="monospace">
              {[rootLabel, ...(chosen.path ? chosen.path.split('/') : [])].join(
                ' / ',
              )}
            </Text>
          </Text>
          <SegmentedControl
            aria-label="What is in this folder"
            value={kind}
            onChange={(value) => setKind(value as SourceKind)}
            data={KINDS}
          />
          <TextInput
            label="Name (optional)"
            placeholder={lastSegment(chosen.path) || rootLabel}
            value={name}
            onChange={(event) => setName(event.currentTarget.value)}
          />
          {error && (
            <Alert role="alert" color="red" icon={<IconAlertCircle />}>
              {error}
            </Alert>
          )}
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={() => setChosen(null)}>
              Back
            </Button>
            <Button
              loading={busy}
              leftSection={<IconFolderPlus size={16} />}
              onClick={() => void add()}
            >
              Add folder
            </Button>
          </Group>
        </Stack>
      ) : (
        <Stack gap="md">
          <NativeSelect
            label="Location"
            value={root}
            onChange={(event) => {
              setRoot(event.currentTarget.value);
              goTo([]);
            }}
            data={roots.map((item) => ({ value: item.id, label: item.label }))}
          />
          <Group gap={4} aria-label="Current folder">
            <Button
              variant="subtle"
              size="compact-sm"
              onClick={() => goTo([])}
              disabled={segments.length === 0}
            >
              {rootLabel}
            </Button>
            {segments.map((segment, index) => (
              <Group key={segments.slice(0, index + 1).join('/')} gap={4}>
                <Text size="sm" c="dimmed">
                  /
                </Text>
                <Button
                  variant="subtle"
                  size="compact-sm"
                  onClick={() => goTo(segments.slice(0, index + 1))}
                  disabled={index === segments.length - 1}
                >
                  {segment}
                </Button>
              </Group>
            ))}
          </Group>
          {error && (
            <Alert role="alert" color="red" icon={<IconAlertCircle />}>
              {error}
            </Alert>
          )}
          {loading ? (
            <Loader size="sm" />
          ) : folders.length === 0 ? (
            <Text size="sm" c="dimmed">
              No folders here.
            </Text>
          ) : (
            <Stack component="ul" gap={4} aria-label="Folders" p={0} m={0}>
              {folders.map((folder) => (
                <Group
                  component="li"
                  key={folder.name}
                  gap="xs"
                  style={{ listStyle: 'none' }}
                >
                  <Button
                    variant="subtle"
                    size="compact-sm"
                    leftSection={<IconFolder size={14} />}
                    aria-label={`Open ${folder.name}`}
                    onClick={() => open(folder)}
                  >
                    {folder.name}
                  </Button>
                  {folder.containsGit && (
                    <Badge variant="light" color="gray">
                      git
                    </Badge>
                  )}
                </Group>
              ))}
            </Stack>
          )}
          {truncated && (
            <Text size="xs" c="dimmed">
              Only the first folders are shown.
            </Text>
          )}
          <Group justify="flex-end" gap="xs">
            <Button variant="default" onClick={close}>
              Cancel
            </Button>
            <Button onClick={choose} disabled={!root || loading}>
              Use this folder
            </Button>
          </Group>
        </Stack>
      )}
    </Modal>
  );
}
