'use client';

import { useEffect, useRef, useState } from 'react';
import {
  AVAILABLE_MODELS,
  getModelCapabilities,
  type AspectRatio,
  type ImageSize,
  type ThinkingLevel,
} from '@/lib/types';

export interface RejectKnobs {
  model: string;
  thinkingLevel: ThinkingLevel;
  imageSize: ImageSize;
  aspectRatio: AspectRatio;
  temperature: number;
}

interface RejectPanelProps {
  initialReason?: string;
  knobs: RejectKnobs;
  onChangeKnobs: (next: RejectKnobs) => void;
  onCancel: () => void;
  onRejectOnly: (reason: string) => void;
  onRejectAndRetry: (reason: string, knobs: RejectKnobs) => void;
}

export function RejectPanel({
  initialReason = '',
  knobs,
  onChangeKnobs,
  onCancel,
  onRejectOnly,
  onRejectAndRetry,
}: RejectPanelProps) {
  const [reason, setReason] = useState(initialReason);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    textareaRef.current?.focus();
  }, []);

  const caps = getModelCapabilities(knobs.model);
  const trimmed = reason.trim();

  // When the model changes, snap stale option values to ones the new model supports.
  const handleModelChange = (model: string) => {
    const next = getModelCapabilities(model);
    const thinkingLevel: ThinkingLevel = next.thinkingLevels.includes(knobs.thinkingLevel)
      ? knobs.thinkingLevel
      : next.thinkingLevels[next.thinkingLevels.length - 1] ?? knobs.thinkingLevel;
    const imageSize: ImageSize = next.imageSizes.includes(knobs.imageSize)
      ? knobs.imageSize
      : next.imageSizes[Math.min(1, next.imageSizes.length - 1)] ?? knobs.imageSize;
    const aspectRatio: AspectRatio = next.aspectRatios.includes(knobs.aspectRatio)
      ? knobs.aspectRatio
      : 'auto';
    onChangeKnobs({ ...knobs, model, thinkingLevel, imageSize, aspectRatio });
  };

  const submitRetry = () => onRejectAndRetry(trimmed, knobs);
  const submitReject = () => onRejectOnly(trimmed);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onCancel();
    } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      submitRetry();
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Reject image"
      className="w-[380px] max-w-[92vw] rounded-2xl bg-zinc-900/95 backdrop-blur-md border border-white/15 shadow-2xl text-white p-4 space-y-3"
      onKeyDown={handleKeyDown}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Reject image</h3>
        <button
          onClick={onCancel}
          className="text-white/50 hover:text-white text-xl leading-none"
          aria-label="Cancel"
          title="Cancel (Esc)"
        >
          &times;
        </button>
      </div>

      <label className="block">
        <span className="text-xs text-white/70 mb-1 block">Reason (used as feedback for the retry)</span>
        <textarea
          ref={textareaRef}
          rows={3}
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          placeholder="What's wrong with this restoration?"
          className="w-full px-3 py-2 text-sm bg-black/40 border border-white/15 rounded-lg placeholder-white/40 focus:outline-none focus:border-white/40 resize-y"
          dir="auto"
        />
      </label>

      <div className="space-y-2.5 pt-1">
        <Field label="Model">
          <select
            value={knobs.model}
            onChange={(e) => handleModelChange(e.target.value)}
            className="w-full px-2 py-1.5 text-xs bg-black/40 border border-white/15 rounded-md text-white focus:outline-none focus:border-white/40"
          >
            {AVAILABLE_MODELS.map((m) => (
              <option key={m.id} value={m.id} className="bg-zinc-900">
                {m.name} — {m.description}
              </option>
            ))}
          </select>
        </Field>

        {caps.thinkingLevels.length > 0 && (
          <Field label="Thinking">
            <SegmentedControl
              options={caps.thinkingLevels}
              value={knobs.thinkingLevel}
              onChange={(v) => onChangeKnobs({ ...knobs, thinkingLevel: v })}
              format={(v) => v.charAt(0) + v.slice(1).toLowerCase()}
            />
          </Field>
        )}

        {caps.imageSizes.length > 0 && (
          <Field label="Resolution">
            <SegmentedControl
              options={caps.imageSizes}
              value={knobs.imageSize}
              onChange={(v) => onChangeKnobs({ ...knobs, imageSize: v })}
            />
          </Field>
        )}

        {caps.aspectRatios.length > 0 && (
          <Field label="Aspect">
            <select
              value={knobs.aspectRatio}
              onChange={(e) => onChangeKnobs({ ...knobs, aspectRatio: e.target.value as AspectRatio })}
              className="w-full px-2 py-1.5 text-xs bg-black/40 border border-white/15 rounded-md text-white focus:outline-none focus:border-white/40"
            >
              {caps.aspectRatios.map((r) => (
                <option key={r} value={r} className="bg-zinc-900">{r}</option>
              ))}
            </select>
          </Field>
        )}

        {caps.temperature && (
          <Field label="Temperature">
            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                value={knobs.temperature}
                onChange={(e) => onChangeKnobs({ ...knobs, temperature: Number(e.target.value) })}
                className="flex-1 accent-white"
              />
              <span className="text-xs tabular-nums text-white/60 w-10 text-right">
                {knobs.temperature.toFixed(2)}
              </span>
            </div>
          </Field>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 pt-2">
        <button
          onClick={onCancel}
          className="px-3 py-1.5 text-xs rounded-md text-white/70 hover:text-white hover:bg-white/10"
        >
          Cancel
        </button>
        <button
          onClick={submitReject}
          className="px-3 py-1.5 text-xs rounded-md border border-white/20 text-white hover:bg-white/10"
          title="Mark as rejected without retrying"
        >
          Reject only
        </button>
        <button
          onClick={submitRetry}
          className="px-3 py-1.5 text-xs rounded-md bg-red-600 text-white font-medium hover:bg-red-700"
          title="Reject and immediately reprocess (⌘/Ctrl+Enter)"
        >
          Reject &amp; Retry
        </button>
      </div>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-white/60 w-20 shrink-0">{label}</span>
      <div className="flex-1 min-w-0">{children}</div>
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
    <div className="inline-flex rounded-md border border-white/15 overflow-hidden bg-black/40">
      {options.map((opt) => (
        <button
          key={opt}
          onClick={() => onChange(opt)}
          className={`px-2.5 py-1 text-xs ${
            value === opt ? 'bg-white/20 text-white' : 'text-white/60 hover:bg-white/10'
          }`}
        >
          {format ? format(opt) : opt}
        </button>
      ))}
    </div>
  );
}
