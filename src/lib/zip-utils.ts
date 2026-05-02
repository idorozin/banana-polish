import JSZip from 'jszip';
import sharp from 'sharp';
import fs from 'fs/promises';
import path from 'path';
import { getMimeType, isImageFile } from './mime';
import type { ImageEntry } from './types';
import { getJob } from './job-store';
import type { ImageAdjustments } from './image-adjustments';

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

function isAdjusted(adj: ImageAdjustments | undefined): adj is ImageAdjustments {
  return !!adj && (adj.rotation !== 0 || adj.brightness !== 100 || adj.contrast !== 100);
}

async function applyAdjustments(buf: Buffer, adj: ImageAdjustments): Promise<Buffer> {
  let pipeline = sharp(buf, { failOn: 'none' });
  const meta = await pipeline.metadata();
  const fmt = meta.format ?? 'jpeg';

  // CSS filter equivalents:
  //   brightness(B%) → multiplies RGB by B/100  → sharp linear(B/100, 0)
  //   contrast(C%)   → (input - 0.5) * C/100 + 0.5 → linear(C/100, 128*(1 - C/100))
  // Combined linear: slope = (B/100)*(C/100), intercept = (B/100)*128*(1 - C/100)
  const b = adj.brightness / 100;
  const c = adj.contrast / 100;
  const slope = b * c;
  const intercept = b * 128 * (1 - c);

  // sharp.rotate before color ops so the orientation is correct in the output bytes.
  if (adj.rotation !== 0) {
    pipeline = pipeline.rotate(adj.rotation, { background: '#000000' });
  }
  if (slope !== 1 || intercept !== 0) {
    pipeline = pipeline.linear(slope, intercept);
  }

  // Re-encode in the source format so the file extension stays valid.
  if (fmt === 'jpeg' || fmt === 'jpg') return pipeline.jpeg({ quality: 92 }).toBuffer();
  if (fmt === 'png') return pipeline.png().toBuffer();
  if (fmt === 'webp') return pipeline.webp({ quality: 92 }).toBuffer();
  if (fmt === 'tiff') return pipeline.tiff().toBuffer();
  return pipeline.jpeg({ quality: 92 }).toBuffer();
}

export async function createDownloadZip(
  jobId: string,
  mode: 'both' | 'repaired-only',
  adjustments?: Record<string, ImageAdjustments>
): Promise<Buffer> {
  const job = await getJob(jobId);
  if (!job) throw new Error('Job not found');

  const zip = new JSZip();

  for (const img of job.images.values()) {
    const repairedPath = path.join(job.basePath, 'repaired', img.relativePath);
    const originalPath = path.join(job.basePath, 'originals', img.relativePath);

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
    const adj = adjustments?.[img.relativePath];
    const transformed = isAdjusted(adj);

    const readAndMaybeAdjust = async (p: string): Promise<Buffer> => {
      const data = await fs.readFile(p);
      if (!transformed) return data;
      try {
        return await applyAdjustments(data, adj);
      } catch (err) {
        console.warn(`Failed to apply adjustments for ${img.relativePath}:`, err);
        return data;
      }
    };

    if (mode === 'both') {
      if (hasRepaired) {
        zip.file(`${dir}${img.filename}`, await readAndMaybeAdjust(repairedPath));
        const originalData = await fs.readFile(originalPath);
        zip.file(`${dir}${nameWithoutExt}_original${ext}`, originalData);
      } else {
        zip.file(`${dir}${img.filename}`, await readAndMaybeAdjust(originalPath));
      }
    } else {
      if (hasRepaired) {
        zip.file(`${dir}${img.filename}`, await readAndMaybeAdjust(repairedPath));
      } else {
        zip.file(`${dir}${img.filename}`, await readAndMaybeAdjust(originalPath));
      }
    }
  }

  return zip.generateAsync({ type: 'nodebuffer', streamFiles: true }) as Promise<Buffer>;
}
