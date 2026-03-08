'use client';

import type { ImageStatus } from '@/lib/types';

const STATUS_STYLES: Record<ImageStatus, string> = {
  pending: 'bg-gray-200 text-gray-700',
  processing: 'bg-blue-200 text-blue-800 animate-pulse',
  completed: 'bg-yellow-200 text-yellow-800',
  failed: 'bg-orange-200 text-orange-800',
  accepted: 'bg-green-200 text-green-800',
  rejected: 'bg-red-200 text-red-800',
};

const STATUS_LABELS: Record<ImageStatus, string> = {
  pending: 'Pending',
  processing: 'Processing',
  completed: 'Ready for Review',
  failed: 'Failed',
  accepted: 'Accepted',
  rejected: 'Rejected',
};

export function StatusBadge({ status }: { status: ImageStatus }) {
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_STYLES[status]}`}>
      {STATUS_LABELS[status]}
    </span>
  );
}
