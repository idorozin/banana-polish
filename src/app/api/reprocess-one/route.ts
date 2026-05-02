import { NextRequest, NextResponse } from 'next/server';
import { getJob } from '@/lib/job-store';
import { reprocessSingleImage } from '@/lib/processing-engine';
import type { AspectRatio, ImageSize, ThinkingLevel } from '@/lib/types';
import { ASPECT_RATIOS, IMAGE_SIZES, THINKING_LEVELS } from '@/lib/types';

export const runtime = 'nodejs';

interface ReprocessOneBody {
  jobId?: string;
  path?: string;
  prompt?: string;
  promptOverride?: string;
  model?: string;
  thinkingLevel?: ThinkingLevel;
  imageSize?: ImageSize;
  aspectRatio?: AspectRatio;
  temperature?: number;
}

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as ReprocessOneBody;
    const { jobId, path, prompt, promptOverride, model, thinkingLevel, imageSize, aspectRatio, temperature } = body;

    if (!jobId || !path) {
      return NextResponse.json({ error: 'jobId and path required' }, { status: 400 });
    }

    const job = await getJob(jobId);
    if (!job) {
      return NextResponse.json({ error: 'Job not found' }, { status: 404 });
    }
    if (!job.images.get(path)) {
      return NextResponse.json({ error: `Image not found: ${path}` }, { status: 404 });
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

    reprocessSingleImage(jobId, path, {
      prompt,
      promptOverride,
      model,
      options: { thinkingLevel, imageSize, aspectRatio, temperature },
    }).catch(err => {
      console.error(`Single reprocess failed for ${jobId}:${path}:`, err);
    });

    return NextResponse.json({ status: 'started' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Reprocess failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
