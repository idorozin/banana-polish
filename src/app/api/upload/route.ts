import { NextRequest, NextResponse } from 'next/server';
import { createJob, getBaseDir, jobImagesToJSON } from '@/lib/job-store';
import { extractZip } from '@/lib/zip-utils';
import { writeLooseImages } from '@/lib/upload-utils';
import type { ImageEntry } from '@/lib/types';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  try {
    const formData = await request.formData();

    const jobId = crypto.randomUUID();
    const basePath = getBaseDir() + '/' + jobId;

    let images: ImageEntry[] = [];

    const zipFile = formData.get('file');
    if (zipFile instanceof File) {
      if (!zipFile.name.toLowerCase().endsWith('.zip')) {
        return NextResponse.json({ error: 'File must be a .zip' }, { status: 400 });
      }
      const buffer = Buffer.from(await zipFile.arrayBuffer());
      images = await extractZip(buffer, basePath);
      if (images.length === 0) {
        return NextResponse.json({ error: 'No image files found in ZIP' }, { status: 400 });
      }
    } else {
      const filesEntries = formData.getAll('files').filter((f): f is File => f instanceof File);
      const pathsRaw = formData.get('paths');
      if (filesEntries.length === 0 || typeof pathsRaw !== 'string') {
        return NextResponse.json({ error: 'No file uploaded' }, { status: 400 });
      }

      let paths: unknown;
      try {
        paths = JSON.parse(pathsRaw);
      } catch {
        return NextResponse.json({ error: 'Invalid paths field' }, { status: 400 });
      }
      if (
        !Array.isArray(paths) ||
        paths.length !== filesEntries.length ||
        !paths.every(p => typeof p === 'string')
      ) {
        return NextResponse.json({ error: 'paths length must match files' }, { status: 400 });
      }

      const inputs = await Promise.all(filesEntries.map(async (f, i) => ({
        buffer: Buffer.from(await f.arrayBuffer()),
        relativePath: paths[i] as string,
      })));
      images = await writeLooseImages(inputs, basePath);
      if (images.length === 0) {
        return NextResponse.json({ error: 'No image files found' }, { status: 400 });
      }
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
