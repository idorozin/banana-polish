import { NextRequest, NextResponse } from 'next/server';
import { getJob } from '@/lib/job-store';
import { reprocessRejected } from '@/lib/processing-engine';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { jobId, additionalPrompt, model, concurrency } = body;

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

    const useModel = model || job.model;
    const useConcurrency = Math.min(Math.max(concurrency || job.concurrency, 1), 10);
    const usePrompt = additionalPrompt || job.repairPrompt;

    reprocessRejected(jobId, usePrompt, useModel, useConcurrency).catch(err => {
      console.error(`Reprocessing failed for job ${jobId}:`, err);
    });

    return NextResponse.json({ status: 'started', count: retryCount });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Reprocess failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
