'use client';

import { useState } from 'react';
import type { ImageEntryJSON } from '@/lib/types';

interface ReviewControlsProps {
  image: ImageEntryJSON;
  onReview: (decision: 'accepted' | 'rejected', reason?: string) => void;
}

export function ReviewControls({ image, onReview }: ReviewControlsProps) {
  const [showReason, setShowReason] = useState(false);
  const [reason, setReason] = useState(image.reviewReason || '');

  if (image.status === 'accepted') {
    return (
      <div className="flex items-center gap-2 justify-center">
        <span className="text-green-400 text-sm font-medium">Accepted</span>
        <button
          onClick={() => onReview('rejected')}
          className="text-xs text-gray-400 hover:text-red-400 underline"
        >
          Undo
        </button>
      </div>
    );
  }

  if (image.status === 'rejected') {
    return (
      <div className="flex flex-col items-center gap-1">
        <div className="flex items-center gap-2">
          <span className="text-red-400 text-sm font-medium">Rejected</span>
          {image.reviewReason && (
            <span className="text-gray-400 text-xs">({image.reviewReason})</span>
          )}
          <button
            onClick={() => onReview('accepted')}
            className="text-xs text-gray-400 hover:text-green-400 underline"
          >
            Undo
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <div className="flex items-center gap-3">
        <button
          onClick={() => onReview('accepted')}
          className="px-6 py-2 bg-green-600 text-white rounded-lg text-sm font-medium hover:bg-green-700 transition-colors"
        >
          Accept
        </button>
        <button
          onClick={() => {
            if (showReason && reason.trim()) {
              onReview('rejected', reason.trim());
              setShowReason(false);
              setReason('');
            } else {
              setShowReason(true);
            }
          }}
          className="px-6 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 transition-colors"
        >
          Reject
        </button>
      </div>
      {showReason && (
        <div className="flex gap-2 w-full max-w-md">
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason for rejection (used for re-processing)"
            className="flex-1 px-3 py-1.5 text-sm border border-gray-600 rounded-lg bg-black/40 text-white placeholder-gray-500"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === 'Enter' && reason.trim()) {
                onReview('rejected', reason.trim());
                setShowReason(false);
                setReason('');
              } else if (e.key === 'Escape') {
                setShowReason(false);
              }
            }}
          />
          <button
            onClick={() => {
              if (reason.trim()) {
                onReview('rejected', reason.trim());
                setShowReason(false);
                setReason('');
              }
            }}
            className="px-3 py-1.5 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700"
          >
            Confirm
          </button>
        </div>
      )}
    </div>
  );
}
