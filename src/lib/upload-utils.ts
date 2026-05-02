import fs from 'fs/promises';
import path from 'path';
import { getMimeType, isImageFile } from './mime';
import type { ImageEntry } from './types';

export interface LooseFileInput {
  buffer: Buffer;
  relativePath: string;
}

// Normalize a client-supplied path and reject anything that would escape the
// originals dir or that points at hidden / macOS-resource-fork files.
function safeRelativePath(rel: string): string | null {
  const normalized = rel
    .replace(/\\/g, '/')
    .replace(/^\/+/, '')
    .replace(/\/+/g, '/');
  if (!normalized) return null;
  const parts = normalized.split('/');
  for (const p of parts) {
    if (!p || p === '.' || p === '..') return null;
    if (p.startsWith('.') || p === '__MACOSX') return null;
  }
  return parts.join('/');
}

export async function writeLooseImages(
  inputs: LooseFileInput[],
  basePath: string,
): Promise<ImageEntry[]> {
  const images: ImageEntry[] = [];
  for (const { buffer, relativePath } of inputs) {
    const safe = safeRelativePath(relativePath);
    if (!safe || !isImageFile(safe)) continue;

    const outPath = path.join(basePath, 'originals', safe);
    await fs.mkdir(path.dirname(outPath), { recursive: true });
    await fs.writeFile(outPath, buffer);

    const filename = path.basename(safe);
    const directory = path.dirname(safe);
    const mimeType = getMimeType(filename) || 'image/jpeg';

    images.push({
      relativePath: safe,
      filename,
      directory: directory === '.' ? '' : directory,
      mimeType,
      originalSize: buffer.length,
      status: 'pending',
      processCount: 0,
    });
  }
  return images;
}
