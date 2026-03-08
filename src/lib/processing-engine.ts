import fs from 'fs/promises';
import path from 'path';
import { repairImage } from './gemini';
import { getJob, updateImage, getJobStats, emitProgress } from './job-store';
import type { ImageEntry } from './types';

async function processOneImage(
  jobId: string,
  img: ImageEntry,
  basePath: string,
  prompt: string,
  model: string
): Promise<void> {
  updateImage(jobId, img.relativePath, { status: 'processing' });
  emitProgress(jobId, {
    type: 'image-done',
    jobId,
    imagePath: img.relativePath,
    imageStatus: 'processing',
    stats: getJobStats(jobId) || undefined,
  });

  const originalPath = path.join(basePath, 'originals', img.relativePath);
  const imageBuffer = await fs.readFile(originalPath);

  let lastError: Error | null = null;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const result = await repairImage(imageBuffer, img.mimeType, prompt, model);
      const repairedPath = path.join(basePath, 'repaired', img.relativePath);
      await fs.mkdir(path.dirname(repairedPath), { recursive: true });
      await fs.writeFile(repairedPath, result.imageBuffer);

      updateImage(jobId, img.relativePath, {
        status: 'completed',
        processCount: img.processCount + 1,
        error: undefined,
      });
      emitProgress(jobId, {
        type: 'image-done',
        jobId,
        imagePath: img.relativePath,
        imageStatus: 'completed',
        stats: getJobStats(jobId) || undefined,
      });
      return;
    } catch (err: unknown) {
      lastError = err instanceof Error ? err : new Error(String(err));
      const msg = lastError.message || '';
      console.error(`[BananaPolish] Error processing ${img.relativePath} (attempt ${attempt + 1}):`, msg);
      // Retry on rate limit (429) or server errors (5xx)
      if (msg.includes('429') || msg.includes('500') || msg.includes('503')) {
        const delay = Math.pow(2, attempt + 1) * 1000;
        await new Promise(r => setTimeout(r, delay));
        continue;
      }
      break; // Don't retry on other errors
    }
  }

  updateImage(jobId, img.relativePath, {
    status: 'failed',
    error: lastError?.message || 'Unknown error',
  });
  emitProgress(jobId, {
    type: 'image-done',
    jobId,
    imagePath: img.relativePath,
    imageStatus: 'failed',
    error: lastError?.message,
    stats: getJobStats(jobId) || undefined,
  });
}

export async function processJob(
  jobId: string,
  prompt: string,
  model: string,
  concurrency: number
): Promise<void> {
  const job = getJob(jobId);
  if (!job) throw new Error('Job not found');

  job.phase = 'processing';
  job.repairPrompt = prompt;
  job.model = model;
  job.concurrency = concurrency;

  const pending = Array.from(job.images.values()).filter(img => img.status === 'pending');
  await runWithConcurrency(jobId, pending, job.basePath, prompt, model, concurrency);

  job.phase = 'reviewing';
  const stats = getJobStats(jobId);
  emitProgress(jobId, { type: 'complete', jobId, stats: stats || undefined });
}

export async function reprocessRejected(
  jobId: string,
  additionalPrompt: string,
  model: string,
  concurrency: number
): Promise<void> {
  const job = getJob(jobId);
  if (!job) throw new Error('Job not found');

  job.phase = 'reprocessing';

  const rejected = Array.from(job.images.values()).filter(img => img.status === 'rejected');

  // Reset rejected to pending with individualized prompts
  for (const img of rejected) {
    updateImage(jobId, img.relativePath, { status: 'pending' });
  }

  // Process each with combined prompt
  const basePrompt = job.repairPrompt || additionalPrompt;
  await runWithConcurrency(
    jobId,
    rejected,
    job.basePath,
    basePrompt,
    model,
    concurrency,
    (img) => {
      let prompt = basePrompt;
      if (img.reviewReason) {
        prompt += `\n\nPrevious restoration attempt was rejected. Feedback: "${img.reviewReason}". Please address this specific feedback in your restoration.`;
      }
      if (additionalPrompt && additionalPrompt !== basePrompt) {
        prompt += `\n\nAdditional instructions: ${additionalPrompt}`;
      }
      console.log(`[BananaPolish] Reprocessing ${img.relativePath} with reason: "${img.reviewReason || '(none)'}"`);
      return prompt;
    }
  );

  job.phase = 'reviewing';
  const stats = getJobStats(jobId);
  emitProgress(jobId, { type: 'complete', jobId, stats: stats || undefined });
}

async function runWithConcurrency(
  jobId: string,
  images: ImageEntry[],
  basePath: string,
  defaultPrompt: string,
  model: string,
  concurrency: number,
  promptFn?: (img: ImageEntry) => string
): Promise<void> {
  let index = 0;

  async function worker(): Promise<void> {
    while (index < images.length) {
      const img = images[index++];
      const prompt = promptFn ? promptFn(img) : defaultPrompt;
      await processOneImage(jobId, img, basePath, prompt, model);
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, images.length) }, () => worker());
  await Promise.all(workers);
}
