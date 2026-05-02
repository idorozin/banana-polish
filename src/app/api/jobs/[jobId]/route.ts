import { NextRequest, NextResponse } from 'next/server';
import { getJob, deleteJob, getJobStats, jobImagesToJSON } from '@/lib/job-store';

export const runtime = 'nodejs';

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const job = await getJob(jobId);
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }
  return NextResponse.json({
    id: job.id,
    phase: job.phase,
    createdAt: job.createdAt,
    model: job.model,
    repairPrompt: job.repairPrompt,
    concurrency: job.concurrency,
    folders: job.folders,
    repairOptions: job.repairOptions,
    images: jobImagesToJSON(job),
    stats: getJobStats(job),
  });
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const job = await getJob(jobId);
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }
  await deleteJob(jobId);
  return NextResponse.json({ status: 'ok' });
}
