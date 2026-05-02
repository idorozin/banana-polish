'use client';

import { useState, useCallback, useRef } from 'react';
import { isImageFile } from '@/lib/mime';
import type { UploadInput } from '@/hooks/use-job';

interface UploadZoneProps {
  onUpload: (input: UploadInput) => Promise<void>;
  progress: number;
  error: string | null;
}

// Minimal types for the FileSystem entry API used by drag-and-drop folder support.
// `webkitGetAsEntry` is the de facto standard despite the prefix and works in all
// major browsers.
interface FsFileEntry {
  isFile: true;
  isDirectory: false;
  name: string;
  file: (cb: (f: File) => void, err?: (e: unknown) => void) => void;
}
interface FsDirEntry {
  isFile: false;
  isDirectory: true;
  name: string;
  createReader: () => FsDirReader;
}
interface FsDirReader {
  readEntries: (cb: (entries: FsEntry[]) => void, err?: (e: unknown) => void) => void;
}
type FsEntry = FsFileEntry | FsDirEntry;

async function readAllEntries(reader: FsDirReader): Promise<FsEntry[]> {
  // readEntries returns entries in batches; call until it returns an empty array.
  return new Promise((resolve, reject) => {
    const all: FsEntry[] = [];
    const read = () => {
      reader.readEntries(
        (entries) => {
          if (entries.length === 0) resolve(all);
          else { all.push(...entries); read(); }
        },
        reject,
      );
    };
    read();
  });
}

async function walkEntry(
  entry: FsEntry,
  prefix: string,
): Promise<{ file: File; relativePath: string }[]> {
  if (entry.isFile) {
    const file = await new Promise<File>((res, rej) => entry.file(res, rej));
    return [{ file, relativePath: prefix + entry.name }];
  }
  const sub = await readAllEntries(entry.createReader());
  const lists = await Promise.all(sub.map(s => walkEntry(s, prefix + entry.name + '/')));
  return lists.flat();
}

async function collectFromDrop(dt: DataTransfer): Promise<UploadInput | null> {
  // Snapshot synchronously — `items` and `files` go stale after the event returns.
  const items = Array.from(dt.items);
  const fallbackFiles = Array.from(dt.files);

  const entries: FsEntry[] = [];
  for (const it of items) {
    const getEntry = (it as unknown as { webkitGetAsEntry?: () => FsEntry | null }).webkitGetAsEntry;
    const e = typeof getEntry === 'function' ? getEntry.call(it) : null;
    if (e) entries.push(e);
  }

  // Single .zip drop keeps the legacy zip flow.
  if (entries.length === 1 && entries[0].isFile) {
    const f = await new Promise<File>((res, rej) =>
      (entries[0] as FsFileEntry).file(res, rej),
    );
    if (f.name.toLowerCase().endsWith('.zip')) {
      return { kind: 'zip', file: f };
    }
  }
  if (entries.length === 0 && fallbackFiles.length === 1 && fallbackFiles[0].name.toLowerCase().endsWith('.zip')) {
    return { kind: 'zip', file: fallbackFiles[0] };
  }

  let collected: { file: File; relativePath: string }[] = [];
  if (entries.length > 0) {
    const lists = await Promise.all(entries.map(e => walkEntry(e, '')));
    collected = lists.flat();
  } else {
    collected = fallbackFiles.map(f => ({ file: f, relativePath: f.name }));
  }
  const images = collected.filter(({ relativePath }) => isImageFile(relativePath));
  if (images.length === 0) return null;
  return { kind: 'files', files: images };
}

function fromZipPicker(fileList: FileList): UploadInput | null {
  const f = fileList[0];
  if (!f || !f.name.toLowerCase().endsWith('.zip')) return null;
  return { kind: 'zip', file: f };
}

function fromFolderPicker(fileList: FileList): UploadInput | null {
  const files = Array.from(fileList)
    .map(f => ({ file: f, relativePath: f.webkitRelativePath || f.name }))
    .filter(({ relativePath }) => isImageFile(relativePath));
  if (files.length === 0) return null;
  return { kind: 'files', files };
}

function fromImagesPicker(fileList: FileList): UploadInput | null {
  const files = Array.from(fileList)
    .map(f => ({ file: f, relativePath: f.name }))
    .filter(({ relativePath }) => isImageFile(relativePath));
  if (files.length === 0) return null;
  return { kind: 'files', files };
}

// `webkitdirectory`/`directory` aren't in React's standard input types — spread
// as a plain object so TS doesn't complain.
const FOLDER_INPUT_PROPS = { webkitdirectory: '', directory: '' } as Record<string, string>;

export function UploadZone({ onUpload, progress, error }: UploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const zipInputRef = useRef<HTMLInputElement>(null);
  const folderInputRef = useRef<HTMLInputElement>(null);
  const imagesInputRef = useRef<HTMLInputElement>(null);

  const submit = useCallback(async (input: UploadInput | null) => {
    if (!input) {
      setLocalError('No supported image files found in that selection');
      return;
    }
    setLocalError(null);
    setIsUploading(true);
    try {
      await onUpload(input);
    } finally {
      setIsUploading(false);
    }
  }, [onUpload]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    collectFromDrop(e.dataTransfer).then(submit);
  }, [submit]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const stop = (e: React.MouseEvent) => e.stopPropagation();

  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh]">
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={(e) => {
          // Don't double-fire when a child button (or its hidden file input) is clicked.
          const t = e.target as HTMLElement;
          if (t.closest('button') || t.tagName === 'INPUT') return;
          imagesInputRef.current?.click();
        }}
        className={`
          w-full max-w-xl p-16 rounded-2xl border-2 border-dashed cursor-pointer
          transition-all duration-200 text-center
          ${isDragging
            ? 'border-blue-500 bg-blue-50 scale-[1.02]'
            : 'border-gray-300 hover:border-gray-400 hover:bg-gray-50'
          }
          ${isUploading ? 'pointer-events-none opacity-60' : ''}
        `}
      >
        <input
          ref={zipInputRef}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          onChange={(e) => {
            const fl = e.target.files;
            if (fl) submit(fromZipPicker(fl));
            e.target.value = '';
          }}
        />
        <input
          ref={folderInputRef}
          type="file"
          multiple
          className="hidden"
          {...FOLDER_INPUT_PROPS}
          onChange={(e) => {
            const fl = e.target.files;
            if (fl) submit(fromFolderPicker(fl));
            e.target.value = '';
          }}
        />
        <input
          ref={imagesInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            const fl = e.target.files;
            if (fl) submit(fromImagesPicker(fl));
            e.target.value = '';
          }}
        />

        <div className="text-5xl mb-4">
          {isUploading ? '...' : isDragging ? '+' : '[ ]'}
        </div>

        <h2 className="text-xl font-semibold mb-2">
          {isUploading ? 'Uploading...' : 'Drop a ZIP, folder, or images'}
        </h2>
        <p className="text-gray-500 text-sm">
          Folder structure is preserved. Click to pick images, or use the options below for a folder or ZIP.
        </p>

        {isUploading && progress > 0 && (
          <div className="mt-4 w-full bg-gray-200 rounded-full h-2">
            <div
              className="bg-blue-500 h-2 rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}

        <div className="mt-6 flex items-center justify-center gap-2 text-xs">
          <button
            type="button"
            onClick={(e) => { stop(e); imagesInputRef.current?.click(); }}
            className="px-3 py-1.5 rounded-md border border-gray-300 hover:bg-gray-50 hover:border-gray-400"
          >
            Pick images
          </button>
          <button
            type="button"
            onClick={(e) => { stop(e); folderInputRef.current?.click(); }}
            className="px-3 py-1.5 rounded-md border border-gray-300 hover:bg-gray-50 hover:border-gray-400"
          >
            Pick folder
          </button>
          <button
            type="button"
            onClick={(e) => { stop(e); zipInputRef.current?.click(); }}
            className="px-3 py-1.5 rounded-md border border-gray-300 hover:bg-gray-50 hover:border-gray-400"
          >
            Pick ZIP
          </button>
        </div>
      </div>

      {(localError || error) && (
        <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm max-w-xl w-full">
          {localError || error}
        </div>
      )}
    </div>
  );
}
