import { NextRequest, NextResponse } from 'next/server';
import { createJob, getBaseDir, jobImagesToJSON } from '@/lib/job-store';
import { extractZip } from '@/lib/zip-utils';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
    }

    if (!file.name.endsWith('.zip')) {
      return NextResponse.json({ error: 'File must be a .zip' }, { status: 400 });
    }

    const jobId = crypto.randomUUID();
    const buffer = Buffer.from(await file.arrayBuffer());
    const basePath = getBaseDir() + '/' + jobId;
    const images = await extractZip(buffer, basePath);

    if (images.length === 0) {
      return NextResponse.json({ error: 'No image files found in ZIP' }, { status: 400 });
    }

    const job = await createJob(jobId, images);

    return NextResponse.json({
      jobId: job.id,
      imageCount: images.length,
      folders: job.folders,
      images: jobImagesToJSON(job),
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Upload failed';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
