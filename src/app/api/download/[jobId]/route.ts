import { NextRequest, NextResponse } from 'next/server';
import { getJob } from '@/lib/job-store';
import { createDownloadZip } from '@/lib/zip-utils';

export const runtime = 'nodejs';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string }> }
) {
  const { jobId } = await params;
  const job = await getJob(jobId);
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }

  const mode = (request.nextUrl.searchParams.get('mode') || 'both') as 'both' | 'repaired-only';

  try {
    const zipBuffer = await createDownloadZip(jobId, mode);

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
