import JSZip from 'jszip';
import fs from 'fs/promises';
import path from 'path';
import { getMimeType, isImageFile } from './mime';
import type { ImageEntry } from './types';
import { getJob } from './job-store';

export async function extractZip(
  buffer: Buffer,
  basePath: string
): Promise<ImageEntry[]> {
  const zip = await JSZip.loadAsync(buffer);
  const images: ImageEntry[] = [];

  const entries: Array<{ relativePath: string; file: JSZip.JSZipObject }> = [];
  zip.forEach((relativePath, file) => {
    if (!file.dir && isImageFile(relativePath)) {
      // Skip macOS resource fork files
      if (relativePath.includes('__MACOSX') || relativePath.startsWith('.')) return;
      entries.push({ relativePath, file });
    }
  });

  for (const { relativePath, file } of entries) {
    const data = await file.async('nodebuffer');
    const outPath = path.join(basePath, 'originals', relativePath);
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, data);

    const filename = path.basename(relativePath);
    const directory = path.dirname(relativePath);
    const mimeType = getMimeType(filename) || 'image/jpeg';

    images.push({
      relativePath,
      filename,
      directory: directory === '.' ? '' : directory,
      mimeType,
      originalSize: data.length,
      status: 'pending',
      processCount: 0,
    });
  }

  return images;
}

export async function createDownloadZip(
  jobId: string,
  mode: 'both' | 'repaired-only'
): Promise<Buffer> {
  const job = await getJob(jobId);
  if (!job) throw new Error('Job not found');

  const zip = new JSZip();

  for (const img of job.images.values()) {
    const repairedPath = path.join(job.basePath, 'repaired', img.relativePath);
    const originalPath = path.join(job.basePath, 'originals', img.relativePath);

    // Check if repaired version exists
    let hasRepaired = false;
    try {
      await fs.access(repairedPath);
      hasRepaired = true;
    } catch {
      // no repaired version
    }

    const ext = path.extname(img.filename);
    const nameWithoutExt = img.filename.slice(0, -ext.length);
    const dir = img.directory ? img.directory + '/' : '';

    if (mode === 'both') {
      // Repaired as original name, original with _original suffix
      if (hasRepaired) {
        const repairedData = await fs.readFile(repairedPath);
        zip.file(`${dir}${img.filename}`, repairedData);
        const originalData = await fs.readFile(originalPath);
        zip.file(`${dir}${nameWithoutExt}_original${ext}`, originalData);
      } else {
        // No repaired version - just include original
        const originalData = await fs.readFile(originalPath);
        zip.file(`${dir}${img.filename}`, originalData);
      }
    } else {
      // Repaired only
      if (hasRepaired) {
        const repairedData = await fs.readFile(repairedPath);
        zip.file(`${dir}${img.filename}`, repairedData);
      } else {
        // Fall back to original
        const originalData = await fs.readFile(originalPath);
        zip.file(`${dir}${img.filename}`, originalData);
      }
    }
  }

  return zip.generateAsync({ type: 'nodebuffer', streamFiles: true }) as Promise<Buffer>;
}
