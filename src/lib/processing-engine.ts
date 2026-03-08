import fs from 'fs/promises';
import path from 'path';
import { repairImage } from './gemini';
import { getJob, updateImage, getJobStats, emitProgress } from './job-store';
import type { ImageEntry } from './types';

const MAX_RETRY_ATTEMPTS = 3;
const RATE_LIMIT_WAIT_MS = 60_000;

type ProcessOutcome = 'completed' | 'rate_limited' | 'failed';

function isRateLimitError(message: string): boolean {
  return message.includes('429');
}

function markImageFailed(jobId: string, img: ImageEntry, error: string): void {
  updateImage(jobId, img.relativePath, {
    status: 'failed',
    error,
  });
  emitProgress(jobId, {
    type: 'image-done',
    jobId,
    imagePath: img.relativePath,
    imageStatus: 'failed',
    error,
    stats: getJobStats(jobId) || undefined,
  });
}

async function processOneImage(
  jobId: string,
  img: ImageEntry,
  basePath: string,
  prompt: string,
  model: string
): Promise<ProcessOutcome> {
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
    return 'completed';
  } catch (err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err));
    const msg = error.message || 'Unknown error';
    console.error(`[BananaPolish] Error processing ${img.relativePath}:`, msg);

    if (isRateLimitError(msg)) {
      updateImage(jobId, img.relativePath, {
        status: 'pending',
        error: `Rate limited (429). Retrying in ${Math.floor(RATE_LIMIT_WAIT_MS / 1000)}s.`,
      });
      emitProgress(jobId, {
        type: 'image-done',
        jobId,
        imagePath: img.relativePath,
        imageStatus: 'pending',
        error: msg,
        stats: getJobStats(jobId) || undefined,
      });
      return 'rate_limited';
    }

    markImageFailed(jobId, img, msg);
    return 'failed';
  }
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
  type QueueItem = {
    img: ImageEntry;
    attempt: number;
    availableAt: number;
  };

  const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
  const queue: QueueItem[] = images.map(img => ({ img, attempt: 1, availableAt: Date.now() }));
  let globalCooldownUntil = 0;

  function activateGlobalCooldown(): void {
    globalCooldownUntil = Math.max(globalCooldownUntil, Date.now() + RATE_LIMIT_WAIT_MS);
  }

  async function getNextReadyItem(): Promise<QueueItem | null> {
    while (true) {
      if (queue.length === 0) return null;

      const now = Date.now();
      if (now < globalCooldownUntil) {
        await sleep(Math.max(50, globalCooldownUntil - now));
        continue;
      }

      let readyIndex = -1;
      let earliestNextTime = Number.POSITIVE_INFINITY;

      for (let i = 0; i < queue.length; i++) {
        const item = queue[i];
        if (item.availableAt <= now) {
          readyIndex = i;
          break;
        }
        earliestNextTime = Math.min(earliestNextTime, item.availableAt);
      }

      if (readyIndex >= 0) {
        const [item] = queue.splice(readyIndex, 1);
        return item;
      }

      const nextAt = Math.min(earliestNextTime, globalCooldownUntil || Number.POSITIVE_INFINITY);
      const waitMs = Math.max(50, nextAt - now);
      await sleep(waitMs);
    }
  }

  async function worker(): Promise<void> {
    while (true) {
      const item = await getNextReadyItem();
      if (!item) return;

      if (Date.now() < globalCooldownUntil) {
        queue.push({
          ...item,
          availableAt: Math.max(item.availableAt, globalCooldownUntil),
        });
        continue;
      }

      const prompt = promptFn ? promptFn(item.img) : defaultPrompt;
      const outcome = await processOneImage(jobId, item.img, basePath, prompt, model);

      if (outcome !== 'rate_limited') continue;
      activateGlobalCooldown();

      if (item.attempt >= MAX_RETRY_ATTEMPTS) {
        markImageFailed(
          jobId,
          item.img,
          `Rate limited (429) after ${MAX_RETRY_ATTEMPTS} attempts.`
        );
        continue;
      }

      queue.push({
        img: item.img,
        attempt: item.attempt + 1,
        availableAt: Math.max(Date.now() + RATE_LIMIT_WAIT_MS, globalCooldownUntil),
      });
      console.warn(
        `[BananaPolish] Rate limit hit for ${item.img.relativePath}. Global cooldown ${Math.floor(RATE_LIMIT_WAIT_MS / 1000)}s; retry attempt ${item.attempt + 1}/${MAX_RETRY_ATTEMPTS}.`
      );
    }
  }

  const workers = Array.from({ length: Math.min(concurrency, images.length) }, () => worker());
  await Promise.all(workers);
}
