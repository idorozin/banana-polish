'use client';

import type { ImageEntryJSON } from '@/lib/types';

interface ReviewControlsProps {
  image: ImageEntryJSON;
  onAccept: () => void;
  onRejectClick: () => void;
  onUndo: () => void;
}

export function ReviewControls({ image, onAccept, onRejectClick, onUndo }: ReviewControlsProps) {
  if (image.status === 'accepted') {
    return (
      <div className="flex items-center gap-2 justify-center">
        <span className="text-green-400 text-sm font-medium">Accepted</span>
        <button
          onClick={onUndo}
          className="text-xs text-gray-400 hover:text-red-400 underline"
        >
          Undo
        </button>
      </div>
    );
  }

  if (image.status === 'rejected') {
    return (
      <div className="flex items-center gap-2 justify-center">
        <span className="text-red-400 text-sm font-medium">Rejected</span>
        {image.reviewReason && (
          <span className="text-gray-400 text-xs max-w-[240px] truncate" title={image.reviewReason}>
            ({image.reviewReason})
          </span>
        )}
        <button
          onClick={onUndo}
          className="text-xs text-gray-400 hover:text-green-400 underline"
        >
          Undo
        </button>
        <button
          onClick={onRejectClick}
          className="text-xs text-white/80 hover:text-white underline"
          title="Retry with different settings"
        >
          Retry…
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <button
        onClick={onAccept}
        className="px-6 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition-colors"
      >
        Accept
      </button>
      <button
        onClick={onRejectClick}
        className="px-6 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 transition-colors"
      >
        Reject…
      </button>
    </div>
  );
}
