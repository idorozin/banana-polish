'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { useJobStatus } from './use-job-status';
import type { AspectRatio, ImageEntryJSON, ImageSize, JobPhase, JobStats, ThinkingLevel } from '@/lib/types';

export interface ReprocessOneInput {
  prompt?: string;
  promptOverride?: string;
  model?: string;
  thinkingLevel?: ThinkingLevel;
  imageSize?: ImageSize;
  aspectRatio?: AspectRatio;
  temperature?: number;
}

// Source can be a single zip file (legacy) or a list of loose files with
// relative paths (folder drop, folder picker, or multi-select images).
export type UploadInput =
  | { kind: 'zip'; file: File }
  | { kind: 'files'; files: Array<{ file: File; relativePath: string }> };

export type AppPhase = 'upload' | 'configure' | 'processing' | 'reviewing' | 'reprocessing' | 'complete';

const STORAGE_KEY = 'bananapolish:activeJobId';

interface UseJobReturn {
  jobId: string | null;
  jobModel: string | null;
  jobRepairPrompt: string | null;
  phase: AppPhase;
  stats: ReturnType<typeof useJobStatus>['stats'];
  images: ImageEntryJSON[];
  folders: string[];
  isConnected: boolean;
  isHydrating: boolean;
  lastImageUpdate: ReturnType<typeof useJobStatus>['lastImageUpdate'];
  upload: (input: UploadInput) => Promise<void>;
  startProcessing: (config: {
    model: string;
    prompt: string;
    concurrency: number;
    thinkingLevel?: ThinkingLevel;
    imageSize?: ImageSize;
    aspectRatio?: AspectRatio;
    temperature?: number;
  }) => Promise<void>;
  submitReviews: (reviews: Array<{ path: string; decision: 'accepted' | 'rejected' | 'completed'; reason?: string }>) => Promise<void>;
  reprocess: (config: {
    additionalPrompt?: string;
    model?: string;
    concurrency?: number;
    thinkingLevel?: ThinkingLevel;
    imageSize?: ImageSize;
    aspectRatio?: AspectRatio;
    temperature?: number;
  }) => Promise<void>;
  reprocessOne: (path: string, input: ReprocessOneInput) => Promise<void>;
  getDownloadUrl: (mode: 'both' | 'repaired-only') => string;
  uploadProgress: number;
  error: string | null;
  loadJob: (id: string) => Promise<void>;
  clearJob: () => void;
}

function phaseFromJob(jobPhase: JobPhase): AppPhase {
  // 'uploaded' from the server maps to client 'configure' (we have a job, no processing yet).
  if (jobPhase === 'uploaded') return 'configure';
  if (jobPhase === 'complete') return 'reviewing';
  return jobPhase;
}

export function useJob(): UseJobReturn {
  const [jobId, setJobId] = useState<string | null>(null);
  const [localPhase, setLocalPhase] = useState<AppPhase>('upload');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [hydratedImages, setHydratedImages] = useState<ImageEntryJSON[]>([]);
  const [hydratedFolders, setHydratedFolders] = useState<string[]>([]);
  const [hydratedStats, setHydratedStats] = useState<JobStats | null>(null);
  const [jobModel, setJobModel] = useState<string | null>(null);
  const [jobRepairPrompt, setJobRepairPrompt] = useState<string | null>(null);
  const [isHydrating, setIsHydrating] = useState(true);
  const [reviewOverrides, setReviewOverrides] = useState<Map<string, { status: 'accepted' | 'rejected' | 'completed'; reason?: string }>>(new Map());
  const didHydrate = useRef(false);

  // Subscribe to SSE only when there's an active server-side job.
  const sseState = useJobStatus(
    jobId && (localPhase === 'configure' || localPhase === 'processing' || localPhase === 'reviewing' || localPhase === 'reprocessing')
      ? jobId
      : null
  );

  const hydrate = useCallback(async (id: string): Promise<boolean> => {
    try {
      const res = await fetch(`/api/jobs/${id}`);
      if (!res.ok) return false;
      const data = await res.json();
      setJobId(data.id);
      setLocalPhase(phaseFromJob(data.phase as JobPhase));
      setHydratedImages(data.images || []);
      setHydratedFolders(data.folders || []);
      setHydratedStats(data.stats || null);
      setJobModel(data.model || null);
      setJobRepairPrompt(data.repairPrompt || null);
      setReviewOverrides(new Map());
      return true;
    } catch {
      return false;
    }
  }, []);

  // Hydrate on mount from localStorage
  useEffect(() => {
    if (didHydrate.current) return;
    didHydrate.current = true;
    if (typeof window === 'undefined') {
      setIsHydrating(false);
      return;
    }
    const stored = window.localStorage.getItem(STORAGE_KEY);
    if (!stored) {
      setIsHydrating(false);
      return;
    }
    hydrate(stored).then((ok) => {
      if (!ok) window.localStorage.removeItem(STORAGE_KEY);
      setIsHydrating(false);
    });
  }, [hydrate]);

  // Persist active jobId
  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (jobId) {
      window.localStorage.setItem(STORAGE_KEY, jobId);
    } else {
      window.localStorage.removeItem(STORAGE_KEY);
    }
  }, [jobId]);

  // Derive phase from SSE state — server flips to 'reviewing' when processing completes.
  const phase: AppPhase = (() => {
    if (sseState.phase === 'reviewing' && (localPhase === 'processing' || localPhase === 'reprocessing')) {
      return 'reviewing';
    }
    return localPhase;
  })();

  const upload = useCallback(async (input: UploadInput) => {
    setError(null);
    setUploadProgress(0);

    const formData = new FormData();
    if (input.kind === 'zip') {
      formData.append('file', input.file);
    } else {
      for (const { file } of input.files) {
        formData.append('files', file);
      }
      formData.append('paths', JSON.stringify(input.files.map(f => f.relativePath)));
    }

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
      setHydratedImages(data.images || []);
      setHydratedFolders(data.folders || []);
      setHydratedStats(null);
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

      setJobModel(config.model);
      setJobRepairPrompt(config.prompt);
      setLocalPhase('processing');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to start processing');
    }
  }, [jobId]);

  const submitReviews = useCallback(async (reviews: Array<{ path: string; decision: 'accepted' | 'rejected' | 'completed'; reason?: string }>) => {
    if (!jobId) return;
    setError(null);

    setReviewOverrides(prev => {
      const next = new Map(prev);
      for (const r of reviews) {
        // 'completed' means undo — store the override so the UI immediately shows
        // Accept/Reject again, even on a freshly hydrated page where baseImages may
        // still hold the prior accepted/rejected status.
        next.set(r.path, { status: r.decision, reason: r.decision === 'completed' ? undefined : r.reason });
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

  const reprocessOne = useCallback(async (path: string, input: ReprocessOneInput) => {
    if (!jobId) return;
    setError(null);

    // Optimistically clear any rejection override so the live SSE status (processing → completed) wins.
    setReviewOverrides(prev => {
      if (!prev.has(path)) return prev;
      const next = new Map(prev);
      next.delete(path);
      return next;
    });

    try {
      const res = await fetch('/api/reprocess-one', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ jobId, path, ...input }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || 'Reprocess failed');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Reprocess failed');
    }
  }, [jobId]);

  const getDownloadUrl = useCallback((mode: 'both' | 'repaired-only') => {
    return `/api/download/${jobId}?mode=${mode}`;
  }, [jobId]);

  const loadJob = useCallback(async (id: string) => {
    setError(null);
    setIsHydrating(true);
    const ok = await hydrate(id);
    setIsHydrating(false);
    if (!ok) setError('Could not load that job');
  }, [hydrate]);

  const clearJob = useCallback(() => {
    setJobId(null);
    setLocalPhase('upload');
    setHydratedImages([]);
    setHydratedFolders([]);
    setHydratedStats(null);
    setJobModel(null);
    setJobRepairPrompt(null);
    setReviewOverrides(new Map());
    setError(null);
  }, []);

  // Apply review overrides on top of SSE/hydrated images.
  const baseImages = sseState.images.length > 0 ? sseState.images : hydratedImages;
  const images = reviewOverrides.size > 0
    ? baseImages.map(img => {
        const override = reviewOverrides.get(img.relativePath);
        if (override) {
          return { ...img, status: override.status, reviewReason: override.reason };
        }
        return img;
      })
    : baseImages;

  const stats = images.length > 0 ? {
    total: images.length,
    completed: images.filter(i => i.status === 'completed').length,
    failed: images.filter(i => i.status === 'failed').length,
    pending: images.filter(i => i.status === 'pending').length,
    processing: images.filter(i => i.status === 'processing').length,
    accepted: images.filter(i => i.status === 'accepted').length,
    rejected: images.filter(i => i.status === 'rejected').length,
  } : sseState.stats || hydratedStats;

  return {
    jobId,
    jobModel,
    jobRepairPrompt,
    phase,
    stats,
    images,
    folders: sseState.folders.length > 0 ? sseState.folders : hydratedFolders,
    isConnected: sseState.isConnected,
    isHydrating,
    lastImageUpdate: sseState.lastImageUpdate,
    upload,
    startProcessing,
    submitReviews,
    reprocess,
    reprocessOne,
    getDownloadUrl,
    uploadProgress,
    error,
    loadJob,
    clearJob,
  };
}
