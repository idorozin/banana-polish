'use client';

import { useState, useCallback, useRef } from 'react';
import type { UploadInput } from '@/hooks/use-job';

interface UploadZoneProps {
  onUpload: (input: UploadInput) => Promise<void>;
  progress: number;
  error: string | null;
}

export function UploadZone({ onUpload, progress, error }: UploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(async (file: File) => {
    if (!file.name.endsWith('.zip')) {
      return;
    }
    setIsUploading(true);
    await onUpload({ kind: 'zip', file });
    setIsUploading(false);
  }, [onUpload]);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files[0];
    if (file) handleFile(file);
  }, [handleFile]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  return (
    <div className="flex flex-col items-center justify-center min-h-[70vh]">
      <div
        onDrop={handleDrop}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onClick={() => fileInputRef.current?.click()}
        className={`
          w-full max-w-xl p-16 rounded-2xl border-2 border-dashed cursor-pointer
          transition-all duration-200 text-center
          ${isDragging
            ? 'border-blue-500 bg-blue-50 scale-[1.02]'
            : 'border-gray-300 hover:border-gray-400 hover:bg-gray-50'
          }
          ${isUploading ? 'pointer-events-none opacity-60' : ''}
        `}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".zip"
          className="hidden"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleFile(file);
          }}
        />

        <div className="text-5xl mb-4">
          {isUploading ? '...' : isDragging ? '+' : '[ ]'}
        </div>

        <h2 className="text-xl font-semibold mb-2">
          {isUploading ? 'Extracting images...' : 'Drop your ZIP file here'}
        </h2>
        <p className="text-gray-500 text-sm">
          Upload a ZIP containing old photos to repair. Folder structure will be preserved.
        </p>

        {isUploading && progress > 0 && (
          <div className="mt-4 w-full bg-gray-200 rounded-full h-2">
            <div
              className="bg-blue-500 h-2 rounded-full transition-all duration-300"
              style={{ width: `${progress}%` }}
            />
          </div>
        )}
      </div>

      {error && (
        <div className="mt-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm max-w-xl w-full">
          {error}
        </div>
      )}
    </div>
  );
}
