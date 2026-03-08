import { NextRequest, NextResponse } from 'next/server';
import { getJob } from '@/lib/job-store';
import fs from 'fs/promises';
import path from 'path';

export const runtime = 'nodejs';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string; path: string[] }> }
) {
  const { jobId, path: pathSegments } = await params;
  const job = getJob(jobId);
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }

  const type = request.nextUrl.searchParams.get('type') || 'repaired';
  const relativePath = pathSegments.join('/');

  const img = job.images.get(relativePath);
  if (!img) {
    return NextResponse.json({ error: 'Image not found' }, { status: 404 });
  }

  const dir = type === 'original' ? 'originals' : 'repaired';
  const filePath = path.join(job.basePath, dir, relativePath);

  try {
    const data = await fs.readFile(filePath);
    return new Response(data, {
      headers: {
        'Content-Type': img.mimeType,
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch {
    // If repaired doesn't exist, fall back to original
    if (type === 'repaired') {
      try {
        const originalPath = path.join(job.basePath, 'originals', relativePath);
        const data = await fs.readFile(originalPath);
        return new Response(data, {
          headers: {
            'Content-Type': img.mimeType,
            'Cache-Control': 'public, max-age=3600',
          },
        });
      } catch {
        return NextResponse.json({ error: 'Image file not found' }, { status: 404 });
      }
    }
    return NextResponse.json({ error: 'Image file not found' }, { status: 404 });
  }
}
