'use client';

import { useState } from 'react';
import type { AspectRatio, ImageSize, JobStats, ThinkingLevel } from '@/lib/types';
import {
  DEFAULT_REPAIR_PROMPT,
  AVAILABLE_MODELS,
  getModelCapabilities,
} from '@/lib/types';

export interface StartConfig {
  model: string;
  prompt: string;
  concurrency: number;
  thinkingLevel?: ThinkingLevel;
  imageSize?: ImageSize;
  aspectRatio?: AspectRatio;
  temperature?: number;
}

interface ProcessingDashboardProps {
  isConfiguring: boolean;
  stats: JobStats | null;
  imageCount: number;
  isConnected: boolean;
  onStart: (config: StartConfig) => void;
}

export function ProcessingDashboard({ isConfiguring, stats, imageCount, isConnected, onStart }: ProcessingDashboardProps) {
  const [model, setModel] = useState<string>(AVAILABLE_MODELS[0].id);
  const [prompt, setPrompt] = useState(DEFAULT_REPAIR_PROMPT);
  const [concurrency, setConcurrency] = useState(5);
  const [thinkingLevel, setThinkingLevel] = useState<ThinkingLevel>('HIGH');
  const [imageSize, setImageSize] = useState<ImageSize>('2K');
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('auto');
  const [temperature, setTemperature] = useState(1);

  const caps = getModelCapabilities(model);

  const handleModelChange = (newModel: string) => {
    const next = getModelCapabilities(newModel);
    setModel(newModel);
    if (next.thinkingLevels.length && !next.thinkingLevels.includes(thinkingLevel)) {
      setThinkingLevel(next.thinkingLevels[next.thinkingLevels.length - 1]);
    }
    if (next.imageSizes.length && !next.imageSizes.includes(imageSize)) {
      setImageSize(next.imageSizes[Math.min(1, next.imageSizes.length - 1)]);
    }
    if (next.aspectRatios.length && !next.aspectRatios.includes(aspectRatio)) {
      setAspectRatio('auto');
    }
  };

  const handleStart = () => {
    onStart({
      model,
      prompt,
      concurrency,
      thinkingLevel: caps.thinkingLevels.length ? thinkingLevel : undefined,
      imageSize: caps.imageSizes.length ? imageSize : undefined,
      aspectRatio: caps.aspectRatios.length ? aspectRatio : undefined,
      temperature: caps.temperature ? temperature : undefined,
    });
  };

  if (isConfiguring) {
    return (
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="text-center mb-8">
          <h2 className="text-2xl font-bold">Ready to Process {imageCount} Images</h2>
          <p className="text-gray-500 mt-1">Configure the repair settings below</p>
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">Model</label>
          <select
            value={model}
            onChange={(e) => handleModelChange(e.target.value)}
            className="w-full p-2.5 border border-gray-300 rounded-lg bg-white text-sm"
          >
            {AVAILABLE_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name} ({m.id}) — {m.description}
              </option>
            ))}
          </select>
        </div>

        {caps.thinkingLevels.length > 0 && (
          <div>
            <label className="block text-sm font-medium mb-2">Thinking</label>
            <SegmentedControl
              options={caps.thinkingLevels}
              value={thinkingLevel}
              onChange={setThinkingLevel}
              format={(v) => v.charAt(0) + v.slice(1).toLowerCase()}
            />
          </div>
        )}

        {caps.imageSizes.length > 0 && (
          <div>
            <label className="block text-sm font-medium mb-2">Resolution</label>
            <SegmentedControl
              options={caps.imageSizes}
              value={imageSize}
              onChange={setImageSize}
            />
          </div>
        )}

        {caps.aspectRatios.length > 0 && (
          <div>
            <label className="block text-sm font-medium mb-2">
              Aspect Ratio
              <span className="ml-2 text-xs text-gray-400">(auto = preserve source)</span>
            </label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
              className="w-full p-2.5 border border-gray-300 rounded-lg bg-white text-sm"
            >
              {caps.aspectRatios.map((r) => (
                <option key={r} value={r}>{r}</option>
              ))}
            </select>
          </div>
        )}

        {caps.temperature && (
          <div>
            <label className="block text-sm font-medium mb-2">
              Temperature: <span className="tabular-nums">{temperature.toFixed(2)}</span>
              <span className="ml-2 text-xs text-gray-400">(Google recommends 1.0)</span>
            </label>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={temperature}
              onChange={(e) => setTemperature(Number(e.target.value))}
              className="w-full accent-blue-600"
            />
            <div className="flex justify-between text-xs text-gray-400 mt-1">
              <span>0 (deterministic)</span>
              <span>1 (creative)</span>
            </div>
          </div>
        )}

        <div>
          <label className="block text-sm font-medium mb-2">Repair Prompt</label>
          <textarea
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            rows={5}
            className="w-full p-2.5 border border-gray-300 rounded-lg text-sm font-mono resize-y"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">
            Concurrency: {concurrency}
          </label>
          <input
            type="range"
            min={1}
            max={10}
            value={concurrency}
            onChange={(e) => setConcurrency(Number(e.target.value))}
            className="w-full"
          />
          <div className="flex justify-between text-xs text-gray-400 mt-1">
            <span>1 (slow)</span>
            <span>10 (fast)</span>
          </div>
        </div>

        <button
          onClick={handleStart}
          className="w-full py-3 bg-blue-600 text-white rounded-lg font-medium hover:bg-blue-700 transition-colors"
        >
          Start Processing
        </button>
      </div>
    );
  }

  // Processing view
  if (!stats) return null;

  const progress = stats.total > 0
    ? ((stats.completed + stats.failed + stats.accepted + stats.rejected) / stats.total) * 100
    : 0;

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-xl font-bold">Processing Images</h2>
        <span className={`text-xs px-2 py-1 rounded-full ${isConnected ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'}`}>
          {isConnected ? 'Connected' : 'Reconnecting...'}
        </span>
      </div>

      <div className="w-full bg-gray-200 rounded-full h-3">
        <div
          className="bg-blue-500 h-3 rounded-full transition-all duration-500"
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="grid grid-cols-4 gap-3 text-center">
        <StatCard label="Completed" value={stats.completed} color="text-green-600" />
        <StatCard label="Processing" value={stats.processing} color="text-blue-600" />
        <StatCard label="Pending" value={stats.pending} color="text-gray-500" />
        <StatCard label="Failed" value={stats.failed} color="text-orange-600" />
      </div>

      <p className="text-sm text-gray-500 text-center">
        {stats.completed + stats.failed + stats.accepted + stats.rejected} of {stats.total} images processed
      </p>
    </div>
  );
}

function StatCard({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="p-3 bg-gray-50 rounded-lg">
      <div className={`text-2xl font-bold ${color}`}>{value}</div>
      <div className="text-xs text-gray-500">{label}</div>
    </div>
  );
}

function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  format,
}: {
  options: readonly T[];
  value: T;
  onChange: (v: T) => void;
  format?: (v: T) => string;
}) {
  return (
    <div className="inline-flex rounded-lg border border-gray-300 overflow-hidden bg-white">
      {options.map((opt) => (
        <button
          key={opt}
          type="button"
          onClick={() => onChange(opt)}
          className={`px-3 py-1.5 text-sm border-r border-gray-300 last:border-r-0 ${
            value === opt
              ? 'bg-blue-600 text-white'
              : 'text-gray-700 hover:bg-gray-50'
          }`}
        >
          {format ? format(opt) : opt}
        </button>
      ))}
    </div>
  );
}
