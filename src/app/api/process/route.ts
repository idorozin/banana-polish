import { NextRequest, NextResponse } from 'next/server';
import { getJob } from '@/lib/job-store';
import { processJob } from '@/lib/processing-engine';
import { DEFAULT_REPAIR_PROMPT } from '@/lib/types';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { jobId, model, prompt, concurrency } = body;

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

    const useModel = model || 'gemini-3.1-flash-image-preview';
    const usePrompt = prompt || DEFAULT_REPAIR_PROMPT;
    const useConcurrency = Math.min(Math.max(concurrency || 5, 1), 10);

    // Start processing async - don't await
    processJob(jobId, usePrompt, useModel, useConcurrency).catch(err => {
      console.error(`Processing failed for job ${jobId}:`, err);
    });

    return NextResponse.json({ status: 'started' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to start processing';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
