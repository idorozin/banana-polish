'use client';

import type { ImageEntryJSON, ImageStatus } from '@/lib/types';

interface FolderTreeProps {
  folders: string[];
  images: ImageEntryJSON[];
  selectedFolder: string | null;
  onSelectFolder: (folder: string | null) => void;
  statusFilter: ImageStatus | 'all';
  onStatusFilter: (filter: ImageStatus | 'all') => void;
}

const STATUS_FILTERS: Array<{ value: ImageStatus | 'all'; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'completed', label: 'Pending Review' },
  { value: 'accepted', label: 'Accepted' },
  { value: 'rejected', label: 'Rejected' },
  { value: 'failed', label: 'Failed' },
];

export function FolderTree({ folders, images, selectedFolder, onSelectFolder, statusFilter, onStatusFilter }: FolderTreeProps) {
  const folderCounts = new Map<string, number>();
  folderCounts.set('__all__', images.length);
  for (const img of images) {
    const dir = img.directory || '';
    folderCounts.set(dir, (folderCounts.get(dir) || 0) + 1);
  }

  return (
    <div className="w-56 shrink-0 space-y-4">
      <div>
        <h3 className="text-xs font-semibold uppercase text-gray-400 mb-2">Status</h3>
        <div className="flex flex-wrap gap-1">
          {STATUS_FILTERS.map(f => (
            <button
              key={f.value}
              onClick={() => onStatusFilter(f.value)}
              className={`px-2 py-1 text-xs rounded-md transition-colors ${
                statusFilter === f.value
                  ? 'bg-blue-100 text-blue-800 font-medium'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div>
        <h3 className="text-xs font-semibold uppercase text-gray-400 mb-2">Folders</h3>
        <div className="space-y-0.5 max-h-[60vh] overflow-y-auto">
          <button
            onClick={() => onSelectFolder(null)}
            className={`w-full text-left px-2 py-1.5 rounded text-sm transition-colors ${
              selectedFolder === null ? 'bg-blue-100 text-blue-800 font-medium' : 'hover:bg-gray-100'
            }`}
          >
            All ({folderCounts.get('__all__') || 0})
          </button>

          {/* Root-level images */}
          {images.some(img => !img.directory) && (
            <button
              onClick={() => onSelectFolder('')}
              className={`w-full text-left px-2 py-1.5 rounded text-sm transition-colors ${
                selectedFolder === '' ? 'bg-blue-100 text-blue-800 font-medium' : 'hover:bg-gray-100'
              }`}
            >
              / ({folderCounts.get('') || 0})
            </button>
          )}

          {folders.map(folder => (
            <button
              key={folder}
              onClick={() => onSelectFolder(folder)}
              className={`w-full text-left px-2 py-1.5 rounded text-sm truncate transition-colors ${
                selectedFolder === folder ? 'bg-blue-100 text-blue-800 font-medium' : 'hover:bg-gray-100'
              }`}
              title={folder}
            >
              {folder} ({folderCounts.get(folder) || 0})
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
