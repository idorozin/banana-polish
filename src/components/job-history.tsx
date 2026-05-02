'use client';

import { useEffect, useState, useCallback } from 'react';
import type { JobSummary } from '@/lib/types';

interface JobHistoryProps {
  onSelect: (id: string) => void;
}

function relativeTime(ms: number): string {
  const diff = Date.now() - ms;
  const seconds = Math.floor(diff / 1000);
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function phaseLabel(phase: JobSummary['phase']): string {
  switch (phase) {
    case 'uploaded': return 'Ready';
    case 'processing': return 'Processing';
    case 'reviewing': return 'Reviewing';
    case 'reprocessing': return 'Reprocessing';
    case 'complete': return 'Complete';
  }
}

export function JobHistory({ onSelect }: JobHistoryProps) {
  const [jobs, setJobs] = useState<JobSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch('/api/jobs');
      if (!res.ok) throw new Error('Failed to load history');
      const data = await res.json();
      setJobs(data.jobs);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load history');
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const handleDelete = useCallback(async (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!confirm('Delete this job and its images?')) return;
    await fetch(`/api/jobs/${id}`, { method: 'DELETE' });
    refresh();
  }, [refresh]);

  if (error) {
    return <div className="text-sm text-red-600">{error}</div>;
  }
  if (!jobs) {
    return <div className="text-sm text-gray-400">Loading history…</div>;
  }
  if (jobs.length === 0) {
    return null;
  }

  return (
    <div className="w-full max-w-xl mt-8">
      <h3 className="text-sm font-semibold text-gray-700 mb-3">Recent jobs</h3>
      <ul className="divide-y border rounded-lg bg-white">
        {jobs.map((job) => {
          const done = job.stats.completed + job.stats.accepted;
          return (
            <li
              key={job.id}
              onClick={() => onSelect(job.id)}
              className="px-4 py-3 hover:bg-gray-50 cursor-pointer flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 text-sm">
                  <span className="font-mono text-gray-500">{job.id.slice(0, 8)}</span>
                  <span className="text-xs px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                    {phaseLabel(job.phase)}
                  </span>
                </div>
                <div className="text-xs text-gray-500 mt-1">
                  {job.imageCount} images · {done}/{job.imageCount} done · {relativeTime(job.updatedAt)}
                </div>
              </div>
              <button
                onClick={(e) => handleDelete(job.id, e)}
                className="text-xs text-gray-400 hover:text-red-600 px-2 py-1"
                aria-label="Delete job"
              >
                Delete
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
