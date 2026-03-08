'use client';

import { useState, useCallback } from 'react';
import { useJobStatus } from './use-job-status';
import type { ImageEntryJSON } from '@/lib/types';

export type AppPhase = 'upload' | 'configure' | 'processing' | 'reviewing' | 'reprocessing' | 'complete';

interface UseJobReturn {
  jobId: string | null;
  phase: AppPhase;
  stats: ReturnType<typeof useJobStatus>['stats'];
  images: ImageEntryJSON[];
  folders: string[];
  isConnected: boolean;
  lastImageUpdate: ReturnType<typeof useJobStatus>['lastImageUpdate'];
  upload: (file: File) => Promise<void>;
  startProcessing: (config: { model: string; prompt: string; concurrency: number }) => Promise<void>;
  submitReviews: (reviews: Array<{ path: string; decision: 'accepted' | 'rejected'; reason?: string }>) => Promise<void>;
  reprocess: (config: { additionalPrompt?: string; model?: string; concurrency?: number }) => Promise<void>;
  getDownloadUrl: (mode: 'both' | 'repaired-only') => string;
  uploadProgress: number;
  error: string | null;
}

export function useJob(): UseJobReturn {
  const [jobId, setJobId] = useState<string | null>(null);
  const [localPhase, setLocalPhase] = useState<AppPhase>('upload');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [uploadedImages, setUploadedImages] = useState<ImageEntryJSON[]>([]);
  const [uploadedFolders, setUploadedFolders] = useState<string[]>([]);
  const [reviewOverrides, setReviewOverrides] = useState<Map<string, { status: 'accepted' | 'rejected'; reason?: string }>>(new Map());

  const sseState = useJobStatus(
    localPhase === 'processing' || localPhase === 'reviewing' || localPhase === 'reprocessing' ? jobId : null
  );

  // Derive phase from SSE state
  const phase: AppPhase = (() => {
    if (sseState.phase === 'reviewing' && (localPhase === 'processing' || localPhase === 'reprocessing')) {
      return 'reviewing';
    }
    return localPhase;
  })();

  const upload = useCallback(async (file: File) => {
    setError(null);
    setUploadProgress(0);

    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData,
      });

      setUploadProgress(100);

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Upload failed');
      }

      const data = await res.json();
      setJobId(data.jobId);
      setUploadedImages(data.images || []);
      setUploadedFolders(data.folders || []);
      setLocalPhase('configure');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    }
  }, []);

  const startProcessing = useCallback(async (config: { model: string; prompt: string; concurrency: number }) => {
    if (!jobId) return;
    setError(null);

    try {
      const res = await fetch('/api/process', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, ...config }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Failed to start processing');
      }

      setLocalPhase('processing');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to start processing');
    }
  }, [jobId]);

  const submitReviews = useCallback(async (reviews: Array<{ path: string; decision: 'accepted' | 'rejected'; reason?: string }>) => {
    if (!jobId) return;
    setError(null);

    // Apply overrides locally immediately for instant UI feedback
    setReviewOverrides(prev => {
      const next = new Map(prev);
      for (const r of reviews) {
        next.set(r.path, { status: r.decision, reason: r.reason });
      }
      return next;
    });

    try {
      const res = await fetch('/api/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, reviews }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Review failed');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Review failed');
    }
  }, [jobId]);

  const reprocess = useCallback(async (config: { additionalPrompt?: string; model?: string; concurrency?: number }) => {
    if (!jobId) return;
    setError(null);

    try {
      const res = await fetch('/api/reprocess', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, ...config }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Reprocess failed');
      }

      setReviewOverrides(new Map());
      setLocalPhase('reprocessing');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Reprocess failed');
    }
  }, [jobId]);

  const getDownloadUrl = useCallback((mode: 'both' | 'repaired-only') => {
    return `/api/download/${jobId}?mode=${mode}`;
  }, [jobId]);

  // Apply review overrides on top of SSE/uploaded images
  const baseImages = sseState.images.length > 0 ? sseState.images : uploadedImages;
  const images = reviewOverrides.size > 0
    ? baseImages.map(img => {
        const override = reviewOverrides.get(img.relativePath);
        if (override) {
          return { ...img, status: override.status, reviewReason: override.reason };
        }
        return img;
      })
    : baseImages;

  // Compute stats from the patched images so review overrides are reflected
  const stats = images.length > 0 ? {
    total: images.length,
    completed: images.filter(i => i.status === 'completed').length,
    failed: images.filter(i => i.status === 'failed').length,
    pending: images.filter(i => i.status === 'pending').length,
    processing: images.filter(i => i.status === 'processing').length,
    accepted: images.filter(i => i.status === 'accepted').length,
    rejected: images.filter(i => i.status === 'rejected').length,
  } : sseState.stats;

  return {
    jobId,
    phase,
    stats,
    images,
    folders: sseState.folders.length > 0 ? sseState.folders : uploadedFolders,
    isConnected: sseState.isConnected,
    lastImageUpdate: sseState.lastImageUpdate,
    upload,
    startProcessing,
    submitReviews,
    reprocess,
    getDownloadUrl,
    uploadProgress,
    error,
  };
}
