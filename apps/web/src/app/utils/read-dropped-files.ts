import type { UploadCandidate } from '../api/upload-files';
import { SKIPPED_FOLDERS } from './upload-filters';

/** The parts of the (non-standard but widely supported) file system entry API that dropped folders need. */
interface FileSystemEntryLike {
  isFile: boolean;
  isDirectory: boolean;
  name: string;
  file?: (
    success: (file: File) => void,
    failure: (error: unknown) => void,
  ) => void;
  createReader?: () => {
    readEntries: (
      success: (entries: FileSystemEntryLike[]) => void,
      failure: (error: unknown) => void,
    ) => void;
  };
}

type ItemWithEntry = DataTransferItem & {
  webkitGetAsEntry?: () => FileSystemEntryLike | null;
};

const readAll = async (
  reader: NonNullable<
    ReturnType<NonNullable<FileSystemEntryLike['createReader']>>
  >,
): Promise<FileSystemEntryLike[]> => {
  const all: FileSystemEntryLike[] = [];
  // readEntries returns a chunk at a time and an empty list at the end.
  for (;;) {
    const chunk = await new Promise<FileSystemEntryLike[]>((resolve, reject) =>
      reader.readEntries(resolve, reject),
    );
    if (chunk.length === 0) return all;
    all.push(...chunk);
  }
};

async function walk(
  entry: FileSystemEntryLike,
  prefix: string,
  into: UploadCandidate[],
  skippedFolders: string[],
): Promise<void> {
  const path = prefix ? `${prefix}/${entry.name}` : entry.name;
  if (entry.isFile && entry.file) {
    const file = await new Promise<File>((resolve, reject) =>
      entry.file?.(resolve, reject),
    );
    into.push({ path, file });
  } else if (entry.isDirectory && entry.createReader) {
    // An excluded folder is not even read, so a dropped project root is quick.
    if (SKIPPED_FOLDERS.has(entry.name)) {
      skippedFolders.push(path);
      return;
    }
    for (const child of await readAll(entry.createReader())) {
      await walk(child, path, into, skippedFolders);
    }
  }
}

export interface DroppedFiles {
  candidates: UploadCandidate[];
  /** Excluded folders that were not read at all. */
  skippedFolders: string[];
}

/** Files of a drop, with dropped folders read through `webkitGetAsEntry`; falls back to the plain file list. */
export async function readDroppedFiles(
  transfer: DataTransfer,
): Promise<DroppedFiles> {
  const entries = [...transfer.items]
    .filter((item) => item.kind === 'file')
    .map((item) => (item as ItemWithEntry).webkitGetAsEntry?.() ?? null);
  if (entries.length === 0 || entries.some((entry) => entry === null)) {
    return {
      candidates: [...transfer.files].map((file) => ({
        path: file.name,
        file,
      })),
      skippedFolders: [],
    };
  }
  const candidates: UploadCandidate[] = [];
  const skippedFolders: string[] = [];
  for (const entry of entries) {
    if (entry) await walk(entry, '', candidates, skippedFolders);
  }
  return { candidates, skippedFolders };
}
