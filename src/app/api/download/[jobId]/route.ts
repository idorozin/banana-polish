import { NextRequest, NextResponse } from 'next/server';
import { getJob } from '@/lib/job-store';
import { createDownloadZip } from '@/lib/zip-utils';
import type { ImageAdjustments } from '@/lib/image-adjustments';

export const runtime = 'nodejs';

async function buildResponse(
  jobId: string,
  mode: 'both' | 'repaired-only',
  adjustments?: Record<string, ImageAdjustments>
) {
  const job = await getJob(jobId);
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }

  try {
    const zipBuffer = await createDownloadZip(jobId, mode, adjustments);
    return new Response(new Uint8Array(zipBuffer), {
      headers: {
        'Content-Type': 'application/zip',
        'Content-Disposition': `attachment; filename="bananapolish-${jobId.slice(0, 8)}.zip"`,
        'Content-Length': zipBuffer.length.toString(),
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Download failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const mode = (request.nextUrl.searchParams.get('mode') || 'both') as 'both' | 'repaired-only';
  return buildResponse(jobId, mode);
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  let body: { mode?: 'both' | 'repaired-only'; adjustments?: Record<string, ImageAdjustments> } = {};
  try {
    body = await request.json();
  } catch {
    // empty body is fine, defaults will be used
  }
  const mode = body.mode ?? 'both';
  return buildResponse(jobId, mode, body.adjustments);
}
