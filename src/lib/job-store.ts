import { EventEmitter } from 'events';
import os from 'os';
import path from 'path';
import fs from 'fs/promises';
import { eq, desc, and } from 'drizzle-orm';
import { db } from './db';
import { jobs as jobsTable, jobImages as jobImagesTable } from './db/schema';
import type {
  JobState,
  JobStats,
  ImageEntry,
  ProgressEvent,
  ImageEntryJSON,
  JobPhase,
  ImageStatus,
  JobSummary,
  RepairOptions,
} from './types';

// In-memory write-through cache + emitters; survives Next.js dev hot reload.
const globalStore = globalThis as unknown as {
  __bananapolish_jobs?: Map<string, JobState>;
  __bananapolish_emitters?: Map<string, EventEmitter>;
  __bananapolish_recovered?: boolean;
};

if (!globalStore.__bananapolish_jobs) {
  globalStore.__bananapolish_jobs = new Map();
}
if (!globalStore.__bananapolish_emitters) {
  globalStore.__bananapolish_emitters = new Map();
}

const cache = globalStore.__bananapolish_jobs;
const jobEmitters = globalStore.__bananapolish_emitters;

const BASE_DIR = path.join(os.homedir(), '.banana-polish', 'jobs');

export function getBaseDir(): string {
  return BASE_DIR;
}

function getOrCreateEmitter(jobId: string): EventEmitter {
  let emitter = jobEmitters.get(jobId);
  if (!emitter) {
    emitter = new EventEmitter();
    jobEmitters.set(jobId, emitter);
  }
  return emitter;
}

async function recoverStaleProcessing(): Promise<void> {
  if (globalStore.__bananapolish_recovered) return;
  globalStore.__bananapolish_recovered = true;
  // Anything left in 'processing' from a previous run is orphaned — reset to pending.
  await db
    .update(jobImagesTable)
    .set({ status: 'pending', error: 'Restarted before completion — re-queue to retry.' })
    .where(eq(jobImagesTable.status, 'processing'));
  // Jobs left in active phases need to be moved back so the user can resume them.
  await db
    .update(jobsTable)
    .set({ phase: 'uploaded', updatedAt: new Date() })
    .where(eq(jobsTable.phase, 'processing'));
  await db
    .update(jobsTable)
    .set({ phase: 'reviewing', updatedAt: new Date() })
    .where(eq(jobsTable.phase, 'reprocessing'));
}

function rowsToJobState(
  jobRow: typeof jobsTable.$inferSelect,
  imageRows: (typeof jobImagesTable.$inferSelect)[]
): JobState {
  const images = new Map<string, ImageEntry>();
  for (const r of imageRows) {
    images.set(r.relativePath, {
      relativePath: r.relativePath,
      filename: r.filename,
      directory: r.directory,
      mimeType: r.mimeType,
      originalSize: r.originalSize,
      status: r.status as ImageStatus,
      error: r.error ?? undefined,
      reviewReason: r.reviewReason ?? undefined,
      processCount: r.processCount,
    });
  }
  return {
    id: jobRow.id,
    phase: jobRow.phase as JobPhase,
    createdAt: jobRow.createdAt.getTime(),
    basePath: jobRow.basePath,
    images,
    repairPrompt: jobRow.repairPrompt,
    model: jobRow.model,
    concurrency: jobRow.concurrency,
    folders: jobRow.folders ?? [],
    repairOptions: (jobRow.repairOptions as RepairOptions | null) ?? undefined,
  };
}

async function loadJobFromDb(id: string): Promise<JobState | undefined> {
  const [jobRow] = await db.select().from(jobsTable).where(eq(jobsTable.id, id));
  if (!jobRow) return undefined;
  const imageRows = await db
    .select()
    .from(jobImagesTable)
    .where(eq(jobImagesTable.jobId, id));
  return rowsToJobState(jobRow, imageRows);
}

export async function createJob(id: string, images: ImageEntry[]): Promise<JobState> {
  await recoverStaleProcessing();
  const basePath = path.join(BASE_DIR, id);
  await fs.mkdir(path.join(basePath, 'originals'), { recursive: true });
  await fs.mkdir(path.join(basePath, 'repaired'), { recursive: true });

  const folderSet = new Set<string>();
  for (const img of images) {
    if (img.directory) folderSet.add(img.directory);
  }
  const folders = Array.from(folderSet).sort();
  const model = 'gemini-3.1-flash-image-preview';

  await db.insert(jobsTable).values({
    id,
    phase: 'uploaded',
    basePath,
    model,
    folders,
  });

  if (images.length > 0) {
    await db.insert(jobImagesTable).values(
      images.map((img) => ({
        jobId: id,
        relativePath: img.relativePath,
        filename: img.filename,
        directory: img.directory,
        mimeType: img.mimeType,
        originalSize: img.originalSize,
        status: img.status,
        error: img.error,
        reviewReason: img.reviewReason,
        processCount: img.processCount,
      }))
    );
  }

  const job: JobState = {
    id,
    phase: 'uploaded',
    createdAt: Date.now(),
    basePath,
    images: new Map(images.map((i) => [i.relativePath, { ...i }])),
    repairPrompt: '',
    model,
    concurrency: 5,
    folders,
  };

  cache.set(id, job);
  getOrCreateEmitter(id);
  return job;
}

export async function getJob(id: string): Promise<JobState | undefined> {
  await recoverStaleProcessing();
  const cached = cache.get(id);
  if (cached) return cached;
  const job = await loadJobFromDb(id);
  if (job) {
    cache.set(id, job);
    getOrCreateEmitter(id);
  }
  return job;
}

export function getJobEmitter(id: string): EventEmitter | undefined {
  return jobEmitters.get(id);
}

export async function updateJob(
  id: string,
  updates: Partial<Pick<JobState, 'phase' | 'repairPrompt' | 'model' | 'concurrency' | 'repairOptions'>>
): Promise<void> {
  const cached = cache.get(id);
  if (cached) Object.assign(cached, updates);
  await db
    .update(jobsTable)
    .set({ ...updates, updatedAt: new Date() })
    .where(eq(jobsTable.id, id));
}

export async function updateImage(
  jobId: string,
  relativePath: string,
  updates: Partial<ImageEntry>
): Promise<void> {
  const cached = cache.get(jobId);
  if (cached) {
    const img = cached.images.get(relativePath);
    if (img) Object.assign(img, updates);
  }
  // Drizzle won't accept undefined values cleanly for nullable cols; normalize.
  const dbUpdates: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(updates)) {
    dbUpdates[k] = v === undefined ? null : v;
  }
  await db
    .update(jobImagesTable)
    .set(dbUpdates)
    .where(
      and(
        eq(jobImagesTable.jobId, jobId),
        eq(jobImagesTable.relativePath, relativePath)
      )
    );
  await db
    .update(jobsTable)
    .set({ updatedAt: new Date() })
    .where(eq(jobsTable.id, jobId));
}

export function getJobStats(job: JobState): JobStats {
  const stats: JobStats = {
    total: 0,
    completed: 0,
    failed: 0,
    pending: 0,
    processing: 0,
    accepted: 0,
    rejected: 0,
  };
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

export async function listJobs(): Promise<JobSummary[]> {
  await recoverStaleProcessing();
  const rows = await db
    .select()
    .from(jobsTable)
    .orderBy(desc(jobsTable.updatedAt));
  if (rows.length === 0) return [];

  const summaries: JobSummary[] = [];
  for (const r of rows) {
    const imgRows = await db
      .select({
        status: jobImagesTable.status,
      })
      .from(jobImagesTable)
      .where(eq(jobImagesTable.jobId, r.id));
    const stats: JobStats = {
      total: imgRows.length,
      completed: 0,
      failed: 0,
      pending: 0,
      processing: 0,
      accepted: 0,
      rejected: 0,
    };
    for (const i of imgRows) {
      switch (i.status as ImageStatus) {
        case 'pending': stats.pending++; break;
        case 'processing': stats.processing++; break;
        case 'completed': stats.completed++; break;
        case 'failed': stats.failed++; break;
        case 'accepted': stats.accepted++; break;
        case 'rejected': stats.rejected++; break;
      }
    }
    summaries.push({
      id: r.id,
      phase: r.phase as JobPhase,
      createdAt: r.createdAt.getTime(),
      updatedAt: r.updatedAt.getTime(),
      model: r.model,
      imageCount: imgRows.length,
      stats,
    });
  }
  return summaries;
}

export async function deleteJob(id: string): Promise<void> {
  const job = await getJob(id);
  cache.delete(id);
  jobEmitters.delete(id);
  await db.delete(jobsTable).where(eq(jobsTable.id, id));
  if (job) {
    try {
      await fs.rm(job.basePath, { recursive: true, force: true });
    } catch {
      // ignore cleanup errors
    }
  }
}
