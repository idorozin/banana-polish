'use client';

import { useState, useMemo } from 'react';
import { StatusBadge } from './status-badge';
import type { ImageEntryJSON, ImageStatus } from '@/lib/types';

interface ImageGalleryProps {
  images: ImageEntryJSON[];
  jobId: string;
  selectedFolder: string | null;
  statusFilter: ImageStatus | 'all';
  onSelectImage: (image: ImageEntryJSON) => void;
}

const PAGE_SIZE = 50;

export function ImageGallery({ images, jobId, selectedFolder, statusFilter, onSelectImage }: ImageGalleryProps) {
  const filterKey = `${selectedFolder ?? ''}::${statusFilter}`;
  const [paging, setPaging] = useState<{ filterKey: string; page: number }>({
    filterKey,
    page: 0,
  });

  const filtered = useMemo(() => {
    let result = images;
    if (selectedFolder !== null) {
      result = result.filter(img => img.directory === selectedFolder);
    }
    if (statusFilter !== 'all') {
      result = result.filter(img => img.status === statusFilter);
    }
    return result;
  }, [images, selectedFolder, statusFilter]);

  const totalPages = Math.ceil(filtered.length / PAGE_SIZE);
  const maxPage = Math.max(0, totalPages - 1);
  const currentPage = Math.min(paging.filterKey === filterKey ? paging.page : 0, maxPage);
  const pageImages = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE);

  if (filtered.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center text-gray-400 text-sm">
        No images match the current filters
      </div>
    );
  }

  return (
    <div className="flex-1 min-w-0">
      <div className="flex items-center justify-between mb-3">
        <span className="text-sm text-gray-500">{filtered.length} images</span>
        {totalPages > 1 && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setPaging(prev => ({
                filterKey,
                page: Math.max(0, (prev.filterKey === filterKey ? prev.page : 0) - 1),
              }))}
              disabled={currentPage === 0}
              className="px-2 py-1 text-xs border rounded disabled:opacity-30 hover:bg-gray-50"
            >
              Prev
            </button>
            <span className="text-xs text-gray-500">
              {currentPage + 1} / {totalPages}
            </span>
            <button
              onClick={() => setPaging(prev => ({
                filterKey,
                page: Math.min(totalPages - 1, (prev.filterKey === filterKey ? prev.page : 0) + 1),
              }))}
              disabled={currentPage >= totalPages - 1}
              className="px-2 py-1 text-xs border rounded disabled:opacity-30 hover:bg-gray-50"
            >
              Next
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-3">
        {pageImages.map(img => (
          <button
            key={img.relativePath}
            onClick={() => onSelectImage(img)}
            className="group relative aspect-square rounded-lg overflow-hidden border border-gray-200 hover:border-blue-400 hover:shadow-md transition-all bg-gray-100"
          >
            <img
              src={`/api/image/${jobId}/${img.relativePath}?type=${
                img.status === 'pending' || img.status === 'processing' ? 'original' : 'repaired'
              }&t=${img.processCount}`}
              alt={img.filename}
              loading="lazy"
              className="w-full h-full object-cover"
            />
            <div className="absolute bottom-0 left-0 right-0 p-1.5 bg-gradient-to-t from-black/60 to-transparent">
              <StatusBadge status={img.status} />
            </div>
            <div className="absolute top-0 left-0 right-0 p-1.5 opacity-0 group-hover:opacity-100 transition-opacity bg-gradient-to-b from-black/40 to-transparent">
              <span className="text-white text-xs truncate block">{img.filename}</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
