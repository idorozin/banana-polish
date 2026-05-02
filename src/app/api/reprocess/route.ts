import { NextRequest, NextResponse } from 'next/server';
import { getJob } from '@/lib/job-store';
import { reprocessRejected } from '@/lib/processing-engine';
import {
  ASPECT_RATIOS,
  IMAGE_SIZES,
  THINKING_LEVELS,
  type AspectRatio,
  type ImageSize,
  type RepairOptions,
  type ThinkingLevel,
} from '@/lib/types';

export const runtime = 'nodejs';

interface ReprocessBody {
  jobId?: string;
  additionalPrompt?: string;
  model?: string;
  concurrency?: number;
  thinkingLevel?: ThinkingLevel;
  imageSize?: ImageSize;
  aspectRatio?: AspectRatio;
  temperature?: number;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as ReprocessBody;
    const { jobId, additionalPrompt, model, concurrency, thinkingLevel, imageSize, aspectRatio, temperature } = body;

    if (!jobId) {
      return NextResponse.json({ error: 'jobId required' }, { status: 400 });
    }

    const job = await getJob(jobId);
    if (!job) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    const retryCount = Array.from(job.images.values()).filter(
      img => img.status === 'rejected' || img.status === 'failed'
    ).length;
    if (retryCount === 0) {
      return NextResponse.json({ error: 'No rejected or failed images to retry' }, { status: 400 });
    }

    if (thinkingLevel && !THINKING_LEVELS.includes(thinkingLevel)) {
      return NextResponse.json({ error: `Invalid thinkingLevel: ${thinkingLevel}` }, { status: 400 });
    }
    if (imageSize && !IMAGE_SIZES.includes(imageSize)) {
      return NextResponse.json({ error: `Invalid imageSize: ${imageSize}` }, { status: 400 });
    }
    if (aspectRatio && !ASPECT_RATIOS.includes(aspectRatio)) {
      return NextResponse.json({ error: `Invalid aspectRatio: ${aspectRatio}` }, { status: 400 });
    }
    if (temperature !== undefined && (typeof temperature !== 'number' || temperature < 0 || temperature > 1)) {
      return NextResponse.json({ error: 'temperature must be between 0 and 1' }, { status: 400 });
    }

    const useModel = model || job.model;
    const useConcurrency = Math.min(Math.max(concurrency || job.concurrency, 1), 10);
    const usePrompt = additionalPrompt || job.repairPrompt;
    const hasOverrides = thinkingLevel !== undefined || imageSize !== undefined || aspectRatio !== undefined || temperature !== undefined;
    const options: RepairOptions | undefined = hasOverrides
      ? { thinkingLevel, imageSize, aspectRatio, temperature }
      : undefined;

    reprocessRejected(jobId, usePrompt, useModel, useConcurrency, options).catch(err => {
      console.error(`Reprocessing failed for job ${jobId}:`, err);
    });

    return NextResponse.json({ status: 'started', count: retryCount });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Reprocess failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
