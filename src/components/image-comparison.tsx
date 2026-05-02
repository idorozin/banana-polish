'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { StatusBadge } from './status-badge';
import { ReviewControls } from './review-controls';
import { RejectPanel, type RejectKnobs } from './reject-panel';
import { AVAILABLE_MODELS, type ImageEntryJSON } from '@/lib/types';
import type { ReprocessOneInput } from '@/hooks/use-job';
import {
  getAdjustments as readAdjustments,
  setAdjustments as writeAdjustments,
  DEFAULT_ADJUSTMENTS,
} from '@/lib/image-adjustments';

interface ImageComparisonProps {
  image: ImageEntryJSON;
  jobId: string;
  allImages: ImageEntryJSON[];
  jobModel: string | null;
  jobRepairPrompt: string | null;
  onClose: () => void;
  onReview: (reviews: Array<{ path: string; decision: 'accepted' | 'rejected' | 'completed'; reason?: string }>) => Promise<void> | void;
  onNavigate: (image: ImageEntryJSON) => void;
  onReprocessOne: (path: string, input: ReprocessOneInput) => Promise<void>;
}

const FALLBACK_KNOBS: RejectKnobs = {
  model: AVAILABLE_MODELS[0].id,
  thinkingLevel: 'HIGH',
  imageSize: '2K',
  aspectRatio: 'auto',
  temperature: 1.0,
};

export function ImageComparison({
  image,
  jobId,
  allImages,
  jobModel,
  jobRepairPrompt,
  onClose,
  onReview,
  onNavigate,
  onReprocessOne,
}: ImageComparisonProps) {
  const [rejectOpen, setRejectOpen] = useState(false);
  const [knobs, setKnobs] = useState<RejectKnobs>(() => ({
    ...FALLBACK_KNOBS,
    model: jobModel || FALLBACK_KNOBS.model,
  }));
  const [sliderPos, setSliderPos] = useState(50);
  const [isDragging, setIsDragging] = useState(false);
  const [viewMode, setViewMode] = useState<'slider' | 'side-by-side'>('slider');
  const [rotation, setRotation] = useState(() => readAdjustments(image.relativePath).rotation);
  const [brightness, setBrightness] = useState(() => readAdjustments(image.relativePath).brightness);
  const [contrast, setContrast] = useState(() => readAdjustments(image.relativePath).contrast);
  const containerRef = useRef<HTMLDivElement>(null);

  const currentIndex = allImages.findIndex(i => i.relativePath === image.relativePath);

  useEffect(() => {
    const adj = readAdjustments(image.relativePath);
    setRotation(adj.rotation);
    setBrightness(adj.brightness);
    setContrast(adj.contrast);
  }, [image.relativePath]);

  useEffect(() => {
    writeAdjustments(image.relativePath, { rotation, brightness, contrast });
  }, [image.relativePath, rotation, brightness, contrast]);

  const resetAdjustments = useCallback(() => {
    setRotation(DEFAULT_ADJUSTMENTS.rotation);
    setBrightness(DEFAULT_ADJUSTMENTS.brightness);
    setContrast(DEFAULT_ADJUSTMENTS.contrast);
  }, []);

  const goPrev = useCallback(() => {
    if (currentIndex > 0) onNavigate(allImages[currentIndex - 1]);
  }, [currentIndex, allImages, onNavigate]);

  const goNext = useCallback(() => {
    if (currentIndex < allImages.length - 1) onNavigate(allImages[currentIndex + 1]);
  }, [currentIndex, allImages, onNavigate]);

  const rotateLeft = useCallback(() => setRotation(r => (r - 90 + 360) % 360), []);
  const rotateRight = useCallback(() => setRotation(r => (r + 90) % 360), []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.key === 'ArrowLeft') goPrev();
      else if (e.key === 'ArrowRight') goNext();
      else if (e.key === 'Escape') onClose();
      else if (e.key === 'r' || e.key === 'R') {
        if (e.shiftKey) rotateLeft();
        else rotateRight();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [goPrev, goNext, onClose, rotateLeft, rotateRight]);

  const isQuarterTurn = rotation % 180 !== 0;
  const filterCss = `brightness(${brightness}%) contrast(${contrast}%)`;
  const imgFx: React.CSSProperties = {
    transform: `rotate(${rotation}deg)`,
    filter: filterCss,
    transition: 'transform 0.2s, filter 0.05s',
  };
  const isAdjusted = rotation !== 0 || brightness !== 100 || contrast !== 100;

  // Swap max dims on quarter turns so the rotated visual fits the viewport.
  const fullFit: React.CSSProperties = isQuarterTurn
    ? { maxWidth: '100vh', maxHeight: '100vw' }
    : { maxWidth: '100vw', maxHeight: '100vh' };
  const halfFit: React.CSSProperties = isQuarterTurn
    ? { maxWidth: '100vh', maxHeight: '50vw' }
    : { maxWidth: '50vw', maxHeight: '100vh' };

  const handleMouseMove = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    if (!isDragging) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = e.clientX - cx;
    const dy = e.clientY - cy;
    // Inverse-rotate the mouse delta into the un-rotated wrapper frame.
    const angle = -rotation * Math.PI / 180;
    const localX = dx * Math.cos(angle) - dy * Math.sin(angle);
    // After CSS rotation the screen-aligned bounding rect's width is the
    // un-rotated height when rotated 90/270, so use the right dim.
    const unrotatedWidth = rotation % 180 === 0 ? rect.width : rect.height;
    if (unrotatedWidth === 0) return;
    const pos = (localX / unrotatedWidth + 0.5) * 100;
    setSliderPos(Math.max(0, Math.min(100, pos)));
  }, [isDragging, rotation]);

  const hasRepaired = image.status !== 'pending' && image.status !== 'processing';
  const isWorking = image.status === 'pending' || image.status === 'processing';

  const handleAccept = useCallback(() => {
    onReview([{ path: image.relativePath, decision: 'accepted' }]);
  }, [image.relativePath, onReview]);

  const handleUndo = useCallback(() => {
    // Clear the review back to "ready for review" so Accept/Reject reappear.
    onReview([{ path: image.relativePath, decision: 'completed' }]);
  }, [image.relativePath, onReview]);

  const handleRejectOnly = useCallback((reason: string) => {
    onReview([{ path: image.relativePath, decision: 'rejected', reason: reason || undefined }]);
    setRejectOpen(false);
  }, [image.relativePath, onReview]);

  const handleRejectAndRetry = useCallback(async (reason: string, k: RejectKnobs, promptOverride?: string) => {
    setRejectOpen(false);
    // Await the review so the reviewReason is persisted server-side before the retry reads it.
    await onReview([{ path: image.relativePath, decision: 'rejected', reason: reason || undefined }]);
    await onReprocessOne(image.relativePath, {
      model: k.model,
      thinkingLevel: k.thinkingLevel,
      imageSize: k.imageSize,
      aspectRatio: k.aspectRatio,
      temperature: k.temperature,
      promptOverride,
    });
  }, [image.relativePath, onReview, onReprocessOne]);

  const originalSrc = `/api/image/${jobId}/${image.relativePath}?type=original&t=${image.processCount}`;
  const repairedSrc = `/api/image/${jobId}/${image.relativePath}?type=repaired&t=${image.processCount}`;

  const stop = (e: React.MouseEvent | React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      className="fixed inset-0 z-50 bg-black"
      onClick={onClose}
    >
      {/* Image area — full viewport */}
      <div className="absolute inset-0 flex items-center justify-center overflow-hidden">
        {hasRepaired && viewMode === 'side-by-side' ? (
          <div
            className="flex flex-row w-full h-full items-center justify-center"
            onClick={stop}
          >
            <div className="flex-1 h-full flex items-center justify-center min-w-0 relative overflow-hidden">
              <img
                src={originalSrc}
                alt="Original"
                className="w-full h-full object-contain"
                style={imgFx}
              />
              <div className="absolute bottom-3 left-3 px-2 py-1 bg-black/50 text-white text-xs rounded">Original</div>
            </div>
            <div className="flex-1 h-full flex items-center justify-center min-w-0 relative overflow-hidden">
              <img
                src={repairedSrc}
                alt="Repaired"
                className="w-full h-full object-contain"
                style={imgFx}
              />
              <div className="absolute bottom-3 right-3 px-2 py-1 bg-black/50 text-white text-xs rounded">Repaired</div>
            </div>
          </div>
        ) : hasRepaired && viewMode === 'slider' ? (
          <div
            ref={containerRef}
            className="relative overflow-hidden select-none shrink-0"
            style={{
              // For quarter turns, swap pre-rotation dims so the rotated visual fits the viewport.
              width: isQuarterTurn ? '100vh' : '100vw',
              height: isQuarterTurn ? '100vw' : '100vh',
              transform: `rotate(${rotation}deg)`,
              filter: filterCss,
              transition: 'transform 0.2s, filter 0.05s, width 0.2s, height 0.2s',
            }}
            onClick={stop}
            onMouseDown={() => setIsDragging(true)}
            onMouseUp={() => setIsDragging(false)}
            onMouseLeave={() => setIsDragging(false)}
            onMouseMove={handleMouseMove}
          >
            <img
              src={repairedSrc}
              alt="Repaired"
              className="block w-full h-full object-contain"
            />
            <div
              className="absolute inset-0"
              style={{ clipPath: `inset(0 ${100 - sliderPos}% 0 0)` }}
            >
              <img
                src={originalSrc}
                alt="Original"
                className="block w-full h-full object-contain"
              />
            </div>
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-white cursor-ew-resize"
              style={{ left: `${sliderPos}%` }}
            >
              <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-8 h-8 bg-white rounded-full flex items-center justify-center shadow-lg">
                <span className="text-gray-600 text-xs">&lt;&gt;</span>
              </div>
            </div>
            <div className="absolute bottom-3 left-3 px-2 py-1 bg-black/50 text-white text-xs rounded">Original</div>
            <div className="absolute bottom-3 right-3 px-2 py-1 bg-black/50 text-white text-xs rounded">Repaired</div>
          </div>
        ) : (
          <img
            src={originalSrc}
            alt="Original"
            className="object-contain"
            style={{ ...fullFit, ...imgFx }}
            onClick={stop}
          />
        )}
      </div>

      {/* Top bar overlay */}
      <div
        className="absolute top-0 inset-x-0 z-20 pointer-events-none bg-gradient-to-b from-black/80 via-black/40 to-transparent pt-3 pb-10 px-3"
        onClick={stop}
      >
        <div className="flex items-center justify-between gap-3 pointer-events-auto">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={onClose}
              className="text-white hover:text-gray-300 w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-2xl leading-none"
              title="Close (Esc)"
            >
              &times;
            </button>
            <span className="text-white text-sm truncate">{image.relativePath}</span>
            <StatusBadge status={image.status} />
            <span className="text-white/60 text-xs whitespace-nowrap">{currentIndex + 1} / {allImages.length}</span>
          </div>
          <div className="flex items-center gap-2 flex-wrap justify-end">
            {hasRepaired && (
              <div className="flex border border-white/30 rounded overflow-hidden">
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
            <div className="flex items-center gap-1">
              <button
                onClick={rotateLeft}
                title="Rotate left (Shift+R)"
                className="w-8 h-8 text-sm border border-white/30 rounded text-white hover:bg-white/10 flex items-center justify-center"
              >
                ↺
              </button>
              <button
                onClick={rotateRight}
                title="Rotate right (R)"
                className="w-8 h-8 text-sm border border-white/30 rounded text-white hover:bg-white/10 flex items-center justify-center"
              >
                ↻
              </button>
            </div>
            <label className="flex items-center gap-2 text-xs text-white/80">
              <span className="w-16 text-right">Brightness</span>
              <input
                type="range"
                min={0}
                max={200}
                value={brightness}
                onChange={e => setBrightness(Number(e.target.value))}
                className="w-28 accent-white"
              />
              <span className="w-9 tabular-nums text-white/60">{brightness}%</span>
            </label>
            <label className="flex items-center gap-2 text-xs text-white/80">
              <span className="w-14 text-right">Contrast</span>
              <input
                type="range"
                min={0}
                max={200}
                value={contrast}
                onChange={e => setContrast(Number(e.target.value))}
                className="w-28 accent-white"
              />
              <span className="w-9 tabular-nums text-white/60">{contrast}%</span>
            </label>
            {isAdjusted && (
              <button
                onClick={resetAdjustments}
                className="px-2 py-1 text-xs border border-white/30 rounded text-white hover:bg-white/10"
              >
                Reset
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Floating Accept/Reject — overlays top-center, above the image */}
      {hasRepaired && !rejectOpen && (
        <div
          className="absolute top-16 left-1/2 -translate-x-1/2 z-20"
          onClick={stop}
        >
          <div className="bg-black/60 backdrop-blur-sm rounded-full px-3 py-1.5 shadow-lg">
            <ReviewControls
              image={image}
              onAccept={handleAccept}
              onRejectClick={() => setRejectOpen(true)}
              onUndo={handleUndo}
            />
          </div>
        </div>
      )}

      {/* Reject panel — replaces the pill while open */}
      {rejectOpen && (
        <div className="absolute top-16 left-1/2 -translate-x-1/2 z-30" onClick={stop}>
          <RejectPanel
            initialReason={image.reviewReason || ''}
            basePrompt={jobRepairPrompt || ''}
            knobs={knobs}
            onChangeKnobs={setKnobs}
            onCancel={() => setRejectOpen(false)}
            onRejectOnly={handleRejectOnly}
            onRejectAndRetry={handleRejectAndRetry}
          />
        </div>
      )}

      {/* Processing overlay — shown while the image is being (re)processed */}
      {isWorking && (
        <div
          className="absolute inset-0 z-10 flex items-center justify-center bg-black/40 backdrop-blur-[2px] pointer-events-none"
        >
          <div className="bg-black/70 text-white text-sm rounded-full px-4 py-2 flex items-center gap-2 shadow-lg">
            <span className="inline-block w-3 h-3 border-2 border-white/40 border-t-white rounded-full animate-spin" />
            {image.status === 'pending' ? 'Queued…' : 'Processing…'}
          </div>
        </div>
      )}

      {/* Left nav */}
      <button
        onClick={(e) => { stop(e); goPrev(); }}
        disabled={currentIndex <= 0}
        title="Previous (←)"
        className="absolute left-3 top-1/2 -translate-y-1/2 z-20 w-12 h-12 rounded-full bg-black/40 hover:bg-black/70 text-white text-3xl flex items-center justify-center disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
      >
        ‹
      </button>

      {/* Right nav */}
      <button
        onClick={(e) => { stop(e); goNext(); }}
        disabled={currentIndex >= allImages.length - 1}
        title="Next (→)"
        className="absolute right-3 top-1/2 -translate-y-1/2 z-20 w-12 h-12 rounded-full bg-black/40 hover:bg-black/70 text-white text-3xl flex items-center justify-center disabled:opacity-20 disabled:cursor-not-allowed transition-colors"
      >
        ›
      </button>
    </div>
  );
}
