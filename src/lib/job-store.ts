import { EventEmitter } from 'events';
import os from 'os';
import path from 'path';
import fs from 'fs/promises';
import type { JobState, JobStats, ImageEntry, ProgressEvent, ImageEntryJSON } from './types';

// Persist across Next.js dev hot reloads by attaching to globalThis
const globalStore = globalThis as unknown as {
  __bananapolish_jobs?: Map<string, JobState>;
  __bananapolish_emitters?: Map<string, EventEmitter>;
};

if (!globalStore.__bananapolish_jobs) {
  globalStore.__bananapolish_jobs = new Map();
}
if (!globalStore.__bananapolish_emitters) {
  globalStore.__bananapolish_emitters = new Map();
}

const jobs = globalStore.__bananapolish_jobs;
const jobEmitters = globalStore.__bananapolish_emitters;

const BASE_DIR = path.join(os.tmpdir(), 'bananapolish');

export function getBaseDir(): string {
  return BASE_DIR;
}

export async function createJob(id: string, images: ImageEntry[]): Promise<JobState> {
  const basePath = path.join(BASE_DIR, id);
  await fs.mkdir(path.join(basePath, 'originals'), { recursive: true });
  await fs.mkdir(path.join(basePath, 'repaired'), { recursive: true });

  const imageMap = new Map<string, ImageEntry>();
  const folderSet = new Set<string>();
  for (const img of images) {
    imageMap.set(img.relativePath, img);
    if (img.directory) folderSet.add(img.directory);
  }

  const job: JobState = {
    id,
    phase: 'uploaded',
    createdAt: Date.now(),
    basePath,
    images: imageMap,
    repairPrompt: '',
    model: 'gemini-2.5-flash-image',
    concurrency: 5,
    folders: Array.from(folderSet).sort(),
  };

  jobs.set(id, job);
  jobEmitters.set(id, new EventEmitter());

  // Clean up old jobs (>24 hours)
  cleanupOldJobs();

  return job;
}

export function getJob(id: string): JobState | undefined {
  return jobs.get(id);
}

export function getJobEmitter(id: string): EventEmitter | undefined {
  return jobEmitters.get(id);
}

export function updateImage(jobId: string, relativePath: string, updates: Partial<ImageEntry>): void {
  const job = jobs.get(jobId);
  if (!job) return;
  const img = job.images.get(relativePath);
  if (!img) return;
  Object.assign(img, updates);
}

export function getJobStats(jobId: string): JobStats | null {
  const job = jobs.get(jobId);
  if (!job) return null;

  const stats: JobStats = { total: 0, completed: 0, failed: 0, pending: 0, processing: 0, accepted: 0, rejected: 0 };
  for (const img of job.images.values()) {
    stats.total++;
    switch (img.status) {
      case 'pending': stats.pending++; break;
      case 'processing': stats.processing++; break;
      case 'completed': stats.completed++; break;
      case 'failed': stats.failed++; break;
      case 'accepted': stats.accepted++; break;
      case 'rejected': stats.rejected++; break;
    }
  }
  return stats;
}

export function emitProgress(jobId: string, event: ProgressEvent): void {
  const emitter = jobEmitters.get(jobId);
  if (emitter) emitter.emit('progress', event);
}

export function jobImagesToJSON(job: JobState): ImageEntryJSON[] {
  return Array.from(job.images.values()).map(img => ({
    relativePath: img.relativePath,
    filename: img.filename,
    directory: img.directory,
    mimeType: img.mimeType,
    originalSize: img.originalSize,
    status: img.status,
    error: img.error,
    reviewReason: img.reviewReason,
    processCount: img.processCount,
  }));
}

async function cleanupOldJobs(): Promise<void> {
  const cutoff = Date.now() - 24 * 60 * 60 * 1000;
  for (const [id, job] of jobs) {
    if (job.createdAt < cutoff) {
      jobs.delete(id);
      jobEmitters.delete(id);
      try {
        await fs.rm(job.basePath, { recursive: true, force: true });
      } catch {
        // ignore cleanup errors
      }
    }
  }
}
