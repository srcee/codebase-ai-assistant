import type {
  SourceKind,
  UploadLimits,
  UploadSkipReason,
} from '@codebase-ai/contracts';
import {
  Alert,
  Button,
  Group,
  List,
  Progress,
  Stack,
  Text,
} from '@mantine/core';
import {
  IconAlertCircle,
  IconCircleCheck,
  IconCloudUpload,
  IconFileText,
  IconFolderUp,
} from '@tabler/icons-react';
import { useRef, useState, type DragEvent } from 'react';
import { useSourceFiles } from '../hooks/use-source-files';
import { formatBytes } from '../utils/format-bytes';
import { readDroppedFiles } from '../utils/read-dropped-files';
import type { ClientSkipReason } from '../utils/upload-filters';
import { ConfirmButton } from './confirm-button';
import classes from './source-files.module.css';

interface SourceFilesProps {
  sourceId: string;
  sourceName: string;
  kind: SourceKind;
  limits: UploadLimits;
  /** The API refuses uploads and deletes while an index job runs. */
  syncing: boolean;
  onChanged: () => void;
}

const SERVER_SKIP_REASONS: Record<UploadSkipReason, string> = {
  'too-large': 'larger than the size limit',
  'unsupported-extension': 'unsupported format',
  'secret-filename': 'looks like a secret file',
  'excluded-path': 'in an excluded folder',
};

const CLIENT_SKIP_REASONS: Record<ClientSkipReason, string> = {
  'excluded-folder':
    'excluded folder (version control, dependencies, or build output)',
  'too-large': 'larger than the size limit',
};

/** Upload files or whole folders by dialog or drag and drop; the files are sent in batches and indexed once at the end. */
export function SourceFiles({
  sourceId,
  sourceName,
  kind,
  limits,
  syncing,
  onChanged,
}: SourceFilesProps) {
  const files = useSourceFiles(sourceId, kind, limits, onChanged);
  const [dragging, setDragging] = useState(false);
  const filesInput = useRef<HTMLInputElement>(null);
  const folderInput = useRef<HTMLInputElement>(null);
  const uploading = files.progress !== null;
  const blocked = syncing || uploading;

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (blocked) return;
    void readDroppedFiles(event.dataTransfer).then((dropped) =>
      files.upload(dropped.candidates, dropped.skippedFolders),
    );
  };

  return (
    <Stack gap="sm">
      <div
        className={classes.dropzone}
        data-active={dragging || undefined}
        data-disabled={blocked || undefined}
        onDragOver={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        <IconCloudUpload
          size={28}
          stroke={1.5}
          className={classes.dropIcon}
          aria-hidden
        />
        <Text size="sm">Drop files or folders here</Text>
        <Group gap="xs" justify="center">
          <Button
            variant="light"
            size="xs"
            leftSection={<IconFileText size={14} />}
            disabled={blocked}
            onClick={() => filesInput.current?.click()}
          >
            Upload files
          </Button>
          <Button
            variant="light"
            size="xs"
            leftSection={<IconFolderUp size={14} />}
            disabled={blocked}
            onClick={() => folderInput.current?.click()}
          >
            Upload folder
          </Button>
        </Group>
        <input
          ref={filesInput}
          type="file"
          multiple
          hidden
          aria-label={`Upload files to ${sourceName}`}
          disabled={blocked}
          onChange={(event) => {
            const picked = [...(event.target.files ?? [])];
            event.target.value = '';
            void files.upload(
              picked.map((file) => ({ path: file.name, file })),
            );
          }}
        />
        <input
          ref={folderInput}
          type="file"
          multiple
          hidden
          // Not in the React typings; browsers read it as a folder picker.
          {...{ webkitdirectory: '' }}
          aria-label={`Upload folder to ${sourceName}`}
          disabled={blocked}
          onChange={(event) => {
            const picked = [...(event.target.files ?? [])];
            event.target.value = '';
            void files.upload(
              picked.map((file) => ({
                path: file.webkitRelativePath || file.name,
                file,
              })),
            );
          }}
        />
        {syncing && (
          <Text size="xs" c="dimmed">
            Uploads wait until the index job ends.
          </Text>
        )}
      </div>
      {files.progress && (
        <Stack gap={4}>
          <Text size="xs" c="dimmed">
            Sending batch {files.progress.batch} of {files.progress.batches}
          </Text>
          <Progress
            aria-label="Upload progress"
            value={files.progress.fraction * 100}
            animated
          />
        </Stack>
      )}
      {files.result && (
        <Alert role="status" color="green" icon={<IconCircleCheck />} p="sm">
          <Text size="sm">
            Stored {files.result.stored}, unchanged {files.result.unchanged},
            skipped{' '}
            {files.result.skipped.length + files.result.clientSkipped.length}.
          </Text>
          {files.result.clientSkipped.length > 0 && (
            <List size="xs" mt={4} aria-label="Skipped in the browser">
              {files.result.clientSkipped.map((skip) => (
                <List.Item key={skip.path}>
                  {skip.path}: {CLIENT_SKIP_REASONS[skip.reason]}
                </List.Item>
              ))}
            </List>
          )}
          {files.result.skipped.length > 0 && (
            <List size="xs" mt={4} aria-label="Skipped uploads">
              {files.result.skipped.map((skip) => (
                <List.Item key={skip.logicalPath}>
                  {skip.logicalPath}: {SERVER_SKIP_REASONS[skip.reason]}
                </List.Item>
              ))}
            </List>
          )}
        </Alert>
      )}
      {files.error && (
        <Alert role="alert" color="red" icon={<IconAlertCircle />} p="sm">
          {files.error}
        </Alert>
      )}
      {files.items.length === 0 ? (
        <Text size="sm" c="dimmed">
          No files yet.
        </Text>
      ) : (
        <ul aria-label={`Files in ${sourceName}`} className={classes.rows}>
          {files.items.map((file) => (
            <li key={file.id} className={classes.row}>
              <IconFileText size={16} stroke={1.6} aria-hidden />
              <Text size="sm" ff="monospace" className={classes.path}>
                {file.logicalPath}
              </Text>
              <Text size="xs" c="dimmed">
                {formatBytes(file.sizeBytes)}
              </Text>
              <ConfirmButton
                label={`Delete ${file.logicalPath}`}
                disabled={blocked}
                onConfirm={() => void files.remove(file.id)}
              />
            </li>
          ))}
        </ul>
      )}
      {files.hasMore && (
        <Group>
          <Button variant="subtle" size="xs" onClick={files.loadMore}>
            More files
          </Button>
        </Group>
      )}
    </Stack>
  );
}
