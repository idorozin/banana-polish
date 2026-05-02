'use client';

import { useState, useCallback, useMemo } from 'react';
import { useJob } from '@/hooks/use-job';
import { UploadZone } from '@/components/upload-zone';
import { ProcessingDashboard } from '@/components/processing-dashboard';
import { FolderTree } from '@/components/folder-tree';
import { ImageGallery } from '@/components/image-gallery';
import { ImageComparison } from '@/components/image-comparison';
import { DownloadSection } from '@/components/download-section';
import { JobHistory } from '@/components/job-history';
import type { ImageEntryJSON, ImageStatus } from '@/lib/types';

export default function Home() {
  const job = useJob();
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<ImageStatus | 'all'>('all');
  const [selectedPath, setSelectedPath] = useState<string | null>(null);

  // Always derive the modal's image from the live images array so SSE updates flow through.
  const selectedImage = useMemo<ImageEntryJSON | null>(
    () => (selectedPath ? job.images.find(i => i.relativePath === selectedPath) ?? null : null),
    [selectedPath, job.images],
  );

  const handleReview = useCallback(async (reviews: Array<{ path: string; decision: 'accepted' | 'rejected' | 'completed'; reason?: string }>) => {
    await job.submitReviews(reviews);
  }, [job]);

  const hasRetryable = job.images.some(img => img.status === 'rejected' || img.status === 'failed');

  return (
    <main className="min-h-screen">
      {/* Header */}
      <header className="border-b px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <button
            onClick={job.clearJob}
            className="text-xl font-bold hover:opacity-70 transition"
            title="Back to start"
          >
            BananaPolish
          </button>
          <div className="flex items-center gap-4">
            {job.phase !== 'upload' && job.stats && (
              <span className="text-sm text-gray-500">
                {job.stats.total} images
              </span>
            )}
            {job.jobId && (
              <button
                onClick={job.clearJob}
                className="text-xs text-gray-500 hover:text-gray-900 px-2 py-1 border rounded"
              >
                New job
              </button>
            )}
          </div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-6 py-8">
        {job.error && (
          <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
            {job.error}
          </div>
        )}

        {/* Upload Phase */}
        {job.phase === 'upload' && (
          <div className="flex flex-col items-center">
            <UploadZone
              onUpload={job.upload}
              progress={job.uploadProgress}
              error={job.error}
            />
            <JobHistory onSelect={job.loadJob} />
          </div>
        )}

        {/* Configure Phase */}
        {job.phase === 'configure' && (
          <ProcessingDashboard
            isConfiguring={true}
            stats={null}
            imageCount={job.images.length || 0}
            isConnected={false}
            onStart={job.startProcessing}
          />
        )}

        {/* Processing / Reprocessing Phase */}
        {(job.phase === 'processing' || job.phase === 'reprocessing') && (
          <div className="space-y-8">
            <ProcessingDashboard
              isConfiguring={false}
              stats={job.stats}
              imageCount={0}
              isConnected={job.isConnected}
              onStart={() => {}}
            />
            {job.jobId && job.images.length > 0 && (
              <div className="flex gap-6">
                <FolderTree
                  folders={job.folders}
                  images={job.images}
                  selectedFolder={selectedFolder}
                  onSelectFolder={setSelectedFolder}
                  statusFilter={statusFilter}
                  onStatusFilter={setStatusFilter}
                />
                <ImageGallery
                  images={job.images}
                  jobId={job.jobId}
                  selectedFolder={selectedFolder}
                  statusFilter={statusFilter}
                  onSelectImage={(img) => setSelectedPath(img.relativePath)}
                />
              </div>
            )}
          </div>
        )}

        {/* Reviewing Phase */}
        {job.phase === 'reviewing' && job.jobId && (
          <div className="space-y-6">
            <DownloadSection
              stats={job.stats}
              getDownloadUrl={job.getDownloadUrl}
              onReprocess={job.reprocess}
              hasRetryable={hasRetryable}
            />

            <div className="flex gap-6">
              <FolderTree
                folders={job.folders}
                images={job.images}
                selectedFolder={selectedFolder}
                onSelectFolder={setSelectedFolder}
                statusFilter={statusFilter}
                onStatusFilter={setStatusFilter}
              />
              <ImageGallery
                images={job.images}
                jobId={job.jobId}
                selectedFolder={selectedFolder}
                statusFilter={statusFilter}
                onSelectImage={(img) => setSelectedPath(img.relativePath)}
              />
            </div>
          </div>
        )}

        {/* Image Comparison Modal */}
        {selectedImage && job.jobId && (
          <ImageComparison
            key={selectedImage.relativePath}
            image={selectedImage}
            jobId={job.jobId}
            allImages={job.images}
            jobModel={job.jobModel}
            jobRepairPrompt={job.jobRepairPrompt}
            onClose={() => setSelectedPath(null)}
            onReview={handleReview}
            onNavigate={(img) => setSelectedPath(img.relativePath)}
            onReprocessOne={job.reprocessOne}
          />
        )}
      </div>
    </main>
  );
}
