'use client';

import { useState, useCallback, useEffect } from 'react';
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

  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex flex-col" onClick={onClose}>
      <div className="flex-1 flex flex-col max-w-6xl mx-auto w-full p-4" onClick={e => e.stopPropagation()}>
        {/* Header */}
        <div className="flex items-center justify-between mb-3">
          <div className="flex items-center gap-3">
            <button onClick={onClose} className="text-white hover:text-gray-300 text-lg">&times;</button>
            <span className="text-white text-sm">{image.relativePath}</span>
            <StatusBadge status={image.status} />
          </div>
          <div className="flex items-center gap-2">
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
          {hasRepaired ? (
            <div
              className="relative w-full max-h-full aspect-auto overflow-hidden rounded-lg select-none"
              style={{ maxHeight: 'calc(100vh - 250px)' }}
              onMouseDown={() => setIsDragging(true)}
              onMouseUp={() => setIsDragging(false)}
              onMouseLeave={() => setIsDragging(false)}
              onMouseMove={handleMouseMove}
            >
              {/* Repaired (background) */}
              <img
                src={`/api/image/${jobId}/${image.relativePath}?type=repaired`}
                alt="Repaired"
                className="w-full h-full object-contain"
              />
              {/* Original (clipped) */}
              <div
                className="absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
              >
                <img
                  src={`/api/image/${jobId}/${image.relativePath}?type=original`}
                  alt="Original"
                  className="w-full h-full object-contain"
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
              src={`/api/image/${jobId}/${image.relativePath}?type=original`}
              alt="Original"
              className="max-h-full max-w-full object-contain rounded-lg"
              style={{ maxHeight: 'calc(100vh - 250px)' }}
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
