import fs from 'fs/promises';
import path from 'path';
import { repairImage } from './gemini';
import { getJob, updateImage, updateJob, getJobStats, emitProgress } from './job-store';
import type { ImageEntry, JobState, RepairOptions } from './types';

const MAX_RETRY_ATTEMPTS = 3;
const RATE_LIMIT_WAIT_MS = 60_000;

type ProcessOutcome = 'completed' | 'rate_limited' | 'failed';

function isRateLimitError(message: string): boolean {
  return message.includes('429');
}

async function markImageFailed(job: JobState, img: ImageEntry, error: string): Promise<void> {
  await updateImage(job.id, img.relativePath, {
    status: 'failed',
    error,
  });
  emitProgress(job.id, {
    type: 'image-done',
    jobId: job.id,
    imagePath: img.relativePath,
    imageStatus: 'failed',
    error,
    stats: getJobStats(job),
  });
}

async function processOneImage(
  job: JobState,
  img: ImageEntry,
  prompt: string,
  model: string,
  options?: RepairOptions
): Promise<ProcessOutcome> {
  await updateImage(job.id, img.relativePath, { status: 'processing' });
  emitProgress(job.id, {
    type: 'image-done',
    jobId: job.id,
    imagePath: img.relativePath,
    imageStatus: 'processing',
    stats: getJobStats(job),
  });

  const originalPath = path.join(job.basePath, 'originals', img.relativePath);
  const imageBuffer = await fs.readFile(originalPath);

  try {
    const result = await repairImage(imageBuffer, img.mimeType, prompt, model, options);
    const repairedPath = path.join(job.basePath, 'repaired', img.relativePath);
    await fs.mkdir(path.dirname(repairedPath), { recursive: true });
    await fs.writeFile(repairedPath, result.imageBuffer);

    await updateImage(job.id, img.relativePath, {
      status: 'completed',
      processCount: img.processCount + 1,
      error: undefined,
    });
    emitProgress(job.id, {
      type: 'image-done',
      jobId: job.id,
      imagePath: img.relativePath,
      imageStatus: 'completed',
      stats: getJobStats(job),
    });
    return 'completed';
  } catch (err: unknown) {
    const error = err instanceof Error ? err : new Error(String(err));
    const msg = error.message || 'Unknown error';
    console.error(`[BananaPolish] Error processing ${img.relativePath}:`, msg);

    if (isRateLimitError(msg)) {
      await updateImage(job.id, img.relativePath, {
        status: 'pending',
        error: `Rate limited (429). Retrying in ${Math.floor(RATE_LIMIT_WAIT_MS / 1000)}s.`,
      });
      emitProgress(job.id, {
        type: 'image-done',
        jobId: job.id,
        imagePath: img.relativePath,
        imageStatus: 'pending',
        error: msg,
        stats: getJobStats(job),
      });
      return 'rate_limited';
    }

    await markImageFailed(job, img, msg);
    return 'failed';
  }
}

export async function processJob(
  jobId: string,
  prompt: string,
  model: string,
  concurrency: number,
  options?: RepairOptions
): Promise<void> {
  const job = await getJob(jobId);
  if (!job) throw new Error('Job not found');

  await updateJob(jobId, {
    phase: 'processing',
    repairPrompt: prompt,
    model,
    concurrency,
    repairOptions: options,
  });

  const pending = Array.from(job.images.values()).filter(img => img.status === 'pending');
  await runWithConcurrency(job, pending, prompt, model, concurrency, undefined, options);

  await updateJob(jobId, { phase: 'reviewing' });
  emitProgress(jobId, { type: 'complete', jobId, stats: getJobStats(job) });
}

export interface ReprocessOneInput {
  prompt?: string;
  promptOverride?: string;
  model?: string;
  options?: RepairOptions;
}

export async function reprocessSingleImage(
  jobId: string,
  relativePath: string,
  input: ReprocessOneInput = {}
): Promise<void> {
  const job = await getJob(jobId);
  if (!job) throw new Error('Job not found');

  const img = job.images.get(relativePath);
  if (!img) throw new Error(`Image not found: ${relativePath}`);

  await updateJob(jobId, { phase: 'reprocessing' });
  await updateImage(jobId, relativePath, { status: 'pending', error: undefined });

  // Refresh the in-memory entry so processOneImage sees the latest reviewReason/processCount.
  const refreshed = (await getJob(jobId))?.images.get(relativePath) ?? img;

  const model = input.model || job.model;

  let prompt: string;
  if (input.promptOverride && input.promptOverride.trim()) {
    prompt = input.promptOverride;
    console.log(`[BananaPolish] Single retry ${relativePath} with FREESTYLE prompt override, model=${model}`);
  } else {
    const basePrompt = input.prompt || job.repairPrompt;
    prompt = basePrompt;
    if (refreshed.reviewReason) {
      prompt += `\n\nPrevious restoration attempt was rejected. Feedback: "${refreshed.reviewReason}". Please address this specific feedback in your restoration.`;
    }
    console.log(`[BananaPolish] Single retry ${relativePath} with reason: "${refreshed.reviewReason || '(none)'}", model=${model}`);
  }

  await processOneImage(job, refreshed, prompt, model, input.options);

  await updateJob(jobId, { phase: 'reviewing' });
  emitProgress(jobId, { type: 'complete', jobId, stats: getJobStats(job) });
}

export async function reprocessRejected(
  jobId: string,
  additionalPrompt: string,
  model: string,
  concurrency: number,
  options?: RepairOptions
): Promise<void> {
  const job = await getJob(jobId);
  if (!job) throw new Error('Job not found');

  // Persist new options if provided; otherwise reuse what's already on the job.
  await updateJob(jobId, {
    phase: 'reprocessing',
    ...(options ? { repairOptions: options } : {}),
  });
  const useOptions = options ?? job.repairOptions;

  // Retry both rejected (user-marked) and failed (API errors).
  const toRetry = Array.from(job.images.values()).filter(
    img => img.status === 'rejected' || img.status === 'failed'
  );

  for (const img of toRetry) {
    await updateImage(jobId, img.relativePath, { status: 'pending', error: undefined });
  }

  const basePrompt = job.repairPrompt || additionalPrompt;
  await runWithConcurrency(
    job,
    toRetry,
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
      console.log(`[BananaPolish] Retrying ${img.relativePath} with reason: "${img.reviewReason || '(none)'}"`);
      return prompt;
    },
    useOptions,
  );

  await updateJob(jobId, { phase: 'reviewing' });
  emitProgress(jobId, { type: 'complete', jobId, stats: getJobStats(job) });
}

async function runWithConcurrency(
  job: JobState,
  images: ImageEntry[],
  defaultPrompt: string,
  model: string,
  concurrency: number,
  promptFn?: (img: ImageEntry) => string,
  options?: RepairOptions,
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
      const outcome = await processOneImage(job, item.img, prompt, model, options);

      if (outcome !== 'rate_limited') continue;
      activateGlobalCooldown();

      if (item.attempt >= MAX_RETRY_ATTEMPTS) {
        await markImageFailed(
          job,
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
