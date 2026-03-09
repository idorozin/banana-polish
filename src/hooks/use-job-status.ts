'use client';

import { useState, useEffect, useRef, useCallback } from 'react';
import type { JobStats, ImageEntryJSON } from '@/lib/types';

interface JobStatusState {
  phase: string | null;
  stats: JobStats | null;
  images: ImageEntryJSON[];
  folders: string[];
  isConnected: boolean;
  lastImageUpdate: { path: string; status: string } | null;
}

const INITIAL_STATE: JobStatusState = {
  phase: null,
  stats: null,
  images: [],
  folders: [],
  isConnected: false,
  lastImageUpdate: null,
};

export function useJobStatus(jobId: string | null) {
  const [state, setState] = useState<JobStatusState>(INITIAL_STATE);

  const eventSourceRef = useRef<EventSource | null>(null);

  const disconnect = useCallback(() => {
    if (eventSourceRef.current) {
      eventSourceRef.current.close();
      eventSourceRef.current = null;
    }
    setState(s => ({ ...s, isConnected: false }));
  }, []);

  useEffect(() => {
    if (!jobId) {
      if (eventSourceRef.current) {
        eventSourceRef.current.close();
        eventSourceRef.current = null;
      }
      return;
    }

    const es = new EventSource(`/api/status/${jobId}`);
    eventSourceRef.current = es;

    es.onopen = () => {
      setState(s => ({ ...s, isConnected: true }));
    };

    es.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data);

        if (data.type === 'init') {
          setState({
            phase: data.phase,
            stats: data.stats,
            images: data.images,
            folders: data.folders,
            isConnected: true,
            lastImageUpdate: null,
          });
        } else if (data.type === 'image-done' || data.type === 'progress') {
          setState(s => {
            const newImages = [...s.images];
            if (data.imagePath) {
              const idx = newImages.findIndex(i => i.relativePath === data.imagePath);
              if (idx >= 0) {
                newImages[idx] = {
                  ...newImages[idx],
                  status: data.imageStatus,
                  error: data.error,
                  processCount: (newImages[idx].processCount || 0) + (data.imageStatus === 'completed' ? 1 : 0),
                };
              }
            }
            return {
              ...s,
              stats: data.stats || s.stats,
              images: newImages,
              lastImageUpdate: data.imagePath
                ? { path: data.imagePath, status: data.imageStatus }
                : s.lastImageUpdate,
            };
          });
        } else if (data.type === 'complete') {
          setState(s => ({
            ...s,
            phase: 'reviewing',
            stats: data.stats || s.stats,
          }));
        } else if (data.type === 'error') {
          console.error('Job error:', data.error);
        }
      } catch {
        // ignore parse errors
      }
    };

    es.onerror = () => {
      setState(s => ({ ...s, isConnected: false }));
      // EventSource will auto-reconnect
    };

    return () => {
      es.close();
    };
  }, [jobId, disconnect]);

  return jobId ? state : INITIAL_STATE;
}
