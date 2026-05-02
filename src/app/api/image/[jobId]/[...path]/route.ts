import { NextRequest, NextResponse } from 'next/server';
import { getJob } from '@/lib/job-store';
import fs from 'fs/promises';
import path from 'path';
import { getMimeType } from '@/lib/mime';

export const runtime = 'nodejs';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ jobId: string; path: string[] }> }
) {
  const { jobId, path: pathSegments } = await params;
  const job = await getJob(jobId);
  if (!job) {
    return NextResponse.json({ error: 'Job not found' }, { status: 404 });
  }

  const type = request.nextUrl.searchParams.get('type') || 'repaired';
  // Decode each segment in case of URL encoding, then join
  const relativePath = pathSegments.map(s => decodeURIComponent(s)).join('/');

  // Try map lookup first, then fall back to reading from disk directly
  const img = job.images.get(relativePath);
  const mimeType = img?.mimeType || getMimeType(relativePath) || 'image/jpeg';

  const dir = type === 'original' ? 'originals' : 'repaired';
  const filePath = path.join(job.basePath, dir, relativePath);

  try {
    const data = await fs.readFile(filePath);
    return new Response(data, {
      headers: {
        'Content-Type': mimeType,
        'Cache-Control': 'no-cache',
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
            'Content-Type': mimeType,
            'Cache-Control': 'no-cache',
          },
        });
      } catch {
        // fall through
      }
    }
    return NextResponse.json(
      { error: 'Image file not found', relativePath, knownPaths: Array.from(job.images.keys()).slice(0, 5) },
      { status: 404 }
    );
  }
}
