import { NextRequest, NextResponse } from 'next/server';
import { getJob } from '@/lib/job-store';
import { processJob } from '@/lib/processing-engine';
import {
  ASPECT_RATIOS,
  DEFAULT_REPAIR_PROMPT,
  IMAGE_SIZES,
  THINKING_LEVELS,
  type AspectRatio,
  type ImageSize,
  type RepairOptions,
  type ThinkingLevel,
} from '@/lib/types';

export const runtime = 'nodejs';

interface ProcessBody {
  jobId?: string;
  model?: string;
  prompt?: string;
  concurrency?: number;
  thinkingLevel?: ThinkingLevel;
  imageSize?: ImageSize;
  aspectRatio?: AspectRatio;
  temperature?: number;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as ProcessBody;
    const { jobId, model, prompt, concurrency, thinkingLevel, imageSize, aspectRatio, temperature } = body;

    if (!jobId) {
      return NextResponse.json({ error: 'jobId required' }, { status: 400 });
    }

    const job = await getJob(jobId);
    if (!job) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }

    if (job.phase !== 'uploaded' && job.phase !== 'reviewing') {
      return NextResponse.json({ error: `Cannot start processing in phase: ${job.phase}` }, { status: 400 });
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

    const useModel = model || 'gemini-3.1-flash-image-preview';
    const usePrompt = prompt || DEFAULT_REPAIR_PROMPT;
    const useConcurrency = Math.min(Math.max(concurrency || 5, 1), 10);
    const options: RepairOptions = { thinkingLevel, imageSize, aspectRatio, temperature };

    // Start processing async - don't await
    processJob(jobId, usePrompt, useModel, useConcurrency, options).catch(err => {
      console.error(`Processing failed for job ${jobId}:`, err);
    });

    return NextResponse.json({ status: 'started' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to start processing';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
