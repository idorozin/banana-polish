'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { StatusBadge } from './status-badge';
import { ReviewControls } from './review-controls';
import type { ImageEntryJSON } from '@/lib/types';

interface ImageComparisonProps {
  image: ImageEntryJSON;
  jobId: string;
  allImages: ImageEntryJSON[];
  onClose: () => void;
  onReview: (reviews: Array<{ path: string; decision: 'accepted' | 'rejected'; reason?: string }>) => void;
  onNavigate: (image: ImageEntryJSON) => void;
}

export function ImageComparison({ image, jobId, allImages, onClose, onReview, onNavigate }: ImageComparisonProps) {
  const [sliderPos, setSliderPos] = useState(50);
  const [isDragging, setIsDragging] = useState(false);
  const [viewMode, setViewMode] = useState<'slider' | 'side-by-side'>('slider');
  const containerRef = useRef<HTMLDivElement>(null);

  const currentIndex = allImages.findIndex(i => i.relativePath === image.relativePath);

  const goPrev = useCallback(() => {
    if (currentIndex > 0) onNavigate(allImages[currentIndex - 1]);
  }, [currentIndex, allImages, onNavigate]);

  const goNext = useCallback(() => {
    if (currentIndex < allImages.length - 1) onNavigate(allImages[currentIndex + 1]);
  }, [currentIndex, allImages, onNavigate]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [goPrev, goNext, onClose]);

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pos = ((e.clientX - rect.left) / rect.width) * 100;
    setSliderPos(Math.max(0, Math.min(100, pos)));
  }, [isDragging]);

  const hasRepaired = image.status !== 'pending' && image.status !== 'processing';

  const originalSrc = `/api/image/${jobId}/${image.relativePath}?type=original&t=${image.processCount}`;
  const repairedSrc = `/api/image/${jobId}/${image.relativePath}?type=repaired&t=${image.processCount}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex flex-col" onClick={onClose}>
      <div className="flex-1 flex flex-col max-w-[96vw] mx-auto w-full p-3 sm:p-4" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between mb-2 gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={onClose} className="text-white hover:text-gray-300 text-lg">&times;</button>
            <span className="text-white text-sm truncate">{image.relativePath}</span>
            <StatusBadge status={image.status} />
          </div>
          <div className="flex items-center gap-2">
            {hasRepaired && (
              <div className="flex border border-white/30 rounded overflow-hidden mr-4">
                <button
                  onClick={() => setViewMode('side-by-side')}
                  className={`px-2 py-1 text-xs ${viewMode === 'side-by-side' ? 'bg-white/20 text-white' : 'text-white/60 hover:bg-white/10'}`}
                >
                  Side by Side
                </button>
                <button
                  onClick={() => setViewMode('slider')}
                  className={`px-2 py-1 text-xs ${viewMode === 'slider' ? 'bg-white/20 text-white' : 'text-white/60 hover:bg-white/10'}`}
                >
                  Slider
                </button>
              </div>
            )}
            <button
              onClick={goPrev}
              disabled={currentIndex <= 0}
              className="px-3 py-1 text-sm text-white border border-white/30 rounded disabled:opacity-30 hover:bg-white/10"
            >
              Prev
            </button>
            <span className="text-white/60 text-xs">{currentIndex + 1} / {allImages.length}</span>
            <button
              onClick={goNext}
              disabled={currentIndex >= allImages.length - 1}
              className="px-3 py-1 text-sm text-white border border-white/30 rounded disabled:opacity-30 hover:bg-white/10"
            >
              Next
            </button>
          </div>
        </div>

        {/* Comparison area */}
        <div className="flex-1 flex items-center justify-center min-h-0">
          {hasRepaired && viewMode === 'side-by-side' ? (
            <div className="flex flex-col lg:flex-row gap-4 w-full h-full items-center justify-center" style={{ maxHeight: 'calc(100vh - 170px)' }}>
              <div className="flex-1 flex flex-col items-center min-w-0">
                <div className="text-white/60 text-xs mb-2">Original</div>
                <img
                  src={originalSrc}
                  alt="Original"
                  className="max-w-full max-h-full object-contain rounded-lg"
                  style={{ maxHeight: 'calc(100vh - 220px)' }}
                />
              </div>
              <div className="flex-1 flex flex-col items-center min-w-0">
                <div className="text-white/60 text-xs mb-2">Repaired</div>
                <img
                  src={repairedSrc}
                  alt="Repaired"
                  className="max-w-full max-h-full object-contain rounded-lg"
                  style={{ maxHeight: 'calc(100vh - 220px)' }}
                />
              </div>
            </div>
          ) : hasRepaired && viewMode === 'slider' ? (
            <div
              ref={containerRef}
              className="relative overflow-hidden rounded-lg select-none inline-flex"
              style={{ maxHeight: 'calc(100vh - 170px)', maxWidth: '100%' }}
              onMouseDown={() => setIsDragging(true)}
              onMouseUp={() => setIsDragging(false)}
              onMouseLeave={() => setIsDragging(false)}
              onMouseMove={handleMouseMove}
            >
              {/* Repaired (full, determines container size) */}
              <img
                src={repairedSrc}
                alt="Repaired"
                className="block max-w-full max-h-full object-contain"
                style={{ maxHeight: 'calc(100vh - 170px)' }}
              />
              {/* Original (absolute overlay, clipped) */}
              <div
                className="absolute inset-0"
                style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
              >
                <img
                  src={originalSrc}
                  alt="Original"
                  className="block w-full h-full object-cover"
                />
              </div>
              {/* Slider handle */}
              <div
                className="absolute top-0 bottom-0 w-0.5 bg-white cursor-ew-resize"
                style={{ left: `${sliderPos}%` }}
              >
                <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 bg-white rounded-full flex items-center justify-center shadow-lg">
                  <span className="text-gray-600 text-xs">&lt;&gt;</span>
                </div>
              </div>
              {/* Labels */}
              <div className="absolute top-2 left-2 px-2 py-1 bg-black/50 text-white text-xs rounded">Original</div>
              <div className="absolute top-2 right-2 px-2 py-1 bg-black/50 text-white text-xs rounded">Repaired</div>
            </div>
          ) : (
            <img
              src={originalSrc}
              alt="Original"
              className="max-h-full max-w-full object-contain rounded-lg"
              style={{ maxHeight: 'calc(100vh - 170px)' }}
            />
          )}
        </div>

        {/* Review controls */}
        {hasRepaired && (
          <div className="mt-3">
            <ReviewControls
              image={image}
              onReview={(decision, reason) => {
                onReview([{ path: image.relativePath, decision, reason }]);
              }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
