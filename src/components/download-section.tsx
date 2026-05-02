'use client';

import { useState } from 'react';
import type { JobStats } from '@/lib/types';
import { AVAILABLE_MODELS } from '@/lib/types';
import { getAllAdjustments } from '@/lib/image-adjustments';

interface DownloadSectionProps {
  stats: JobStats | null;
  getDownloadUrl: (mode: 'both' | 'repaired-only') => string;
  onReprocess: (config: { additionalPrompt?: string; model?: string }) => void;
  hasRetryable: boolean;
}

export function DownloadSection({ stats, getDownloadUrl, onReprocess, hasRetryable }: DownloadSectionProps) {
  const [mode, setMode] = useState<'both' | 'repaired-only'>('both');
  const [reprocessPrompt, setReprocessPrompt] = useState('');
  const [showReprocess, setShowReprocess] = useState(false);
  const [retryModel, setRetryModel] = useState<string>(AVAILABLE_MODELS[0].id);
  const [downloading, setDownloading] = useState(false);
  const retryCount = (stats?.rejected || 0) + (stats?.failed || 0);

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    try {
      const url = getDownloadUrl(mode);
      const adjustments = getAllAdjustments();
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mode, adjustments }),
      });
      if (!res.ok) throw new Error(`Download failed (${res.status})`);
      const blob = await res.blob();
      const disposition = res.headers.get('Content-Disposition') || '';
      const match = /filename="([^"]+)"/.exec(disposition);
      const filename = match ? match[1] : 'download.zip';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch (err) {
      alert(err instanceof Error ? err.message : 'Download failed');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="max-w-xl mx-auto space-y-6 p-6 bg-gray-50 rounded-xl">
      {stats && (
        <div className="grid grid-cols-3 gap-3 text-center text-sm">
          <div className="p-3 bg-green-50 rounded-lg">
            <div className="text-lg font-bold text-green-600">{stats.accepted}</div>
            <div className="text-gray-500">Accepted</div>
          </div>
          <div className="p-3 bg-red-50 rounded-lg">
            <div className="text-lg font-bold text-red-600">{stats.rejected}</div>
            <div className="text-gray-500">Rejected</div>
          </div>
          <div className="p-3 bg-orange-50 rounded-lg">
            <div className="text-lg font-bold text-orange-600">{stats.failed}</div>
            <div className="text-gray-500">Failed</div>
          </div>
        </div>
      )}

      {hasRetryable && (
        <div className="space-y-2">
          {!showReprocess ? (
            <button
              onClick={() => setShowReprocess(true)}
              className="w-full py-2.5 border-2 border-dashed border-red-300 text-red-600 rounded-lg text-sm font-medium hover:bg-red-50 transition-colors"
            >
              Retry {retryCount} {retryCount === 1 ? 'Image' : 'Images'}
              {(stats?.failed || 0) > 0 && ` (${stats?.failed} failed, ${stats?.rejected || 0} rejected)`}
            </button>
          ) : (
            <div className="p-4 border border-red-200 rounded-lg space-y-3">
              <p className="text-sm text-gray-600">
                Failed and rejected images will be retried. Rejected ones reuse their feedback as guidance.
              </p>
              <div>
                <label className="block text-xs font-medium mb-1 text-gray-700">Model</label>
                <select
                  value={retryModel}
                  onChange={(e) => setRetryModel(e.target.value)}
                  className="w-full p-2 border border-gray-300 rounded-lg bg-white text-sm"
                >
                  {AVAILABLE_MODELS.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name} ({m.id}) — {m.description}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium mb-1 text-gray-700">Additional prompt (optional)</label>
                <textarea
                  value={reprocessPrompt}
                  onChange={(e) => setReprocessPrompt(e.target.value)}
                  placeholder="Extra instructions for the retry"
                  rows={3}
                  className="w-full p-2.5 border border-gray-300 rounded-lg text-sm resize-y"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={() => {
                    onReprocess({
                      additionalPrompt: reprocessPrompt || undefined,
                      model: retryModel,
                    });
                    setShowReprocess(false);
                  }}
                  className="flex-1 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700"
                >
                  Start Retry
                </button>
                <button
                  onClick={() => setShowReprocess(false)}
                  className="px-4 py-2 border border-gray-300 rounded-lg text-sm hover:bg-gray-100"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      <div className="space-y-3">
        <h3 className="font-semibold">Download</h3>
        <div className="space-y-2">
          <label className="flex items-center gap-2 p-3 border rounded-lg cursor-pointer hover:bg-white transition-colors">
            <input
              type="radio"
              name="mode"
              checked={mode === 'both'}
              onChange={() => setMode('both')}
              className="text-blue-600"
            />
            <div>
              <div className="text-sm font-medium">Original + Repaired</div>
              <div className="text-xs text-gray-500">
                Originals saved as name_original.ext, repaired as name.ext
              </div>
            </div>
          </label>
          <label className="flex items-center gap-2 p-3 border rounded-lg cursor-pointer hover:bg-white transition-colors">
            <input
              type="radio"
              name="mode"
              checked={mode === 'repaired-only'}
              onChange={() => setMode('repaired-only')}
              className="text-blue-600"
            />
            <div>
              <div className="text-sm font-medium">Repaired Only</div>
              <div className="text-xs text-gray-500">
                Only repaired images (falls back to original if repair failed)
              </div>
            </div>
          </label>
        </div>

        <button
          onClick={handleDownload}
          disabled={downloading}
          className="block w-full py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors text-center disabled:opacity-60 disabled:cursor-not-allowed"
        >
          {downloading ? 'Preparing ZIP…' : 'Download ZIP'}
        </button>
      </div>
    </div>
  );
}
