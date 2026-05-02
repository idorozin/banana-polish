export type ImageStatus = 'pending' | 'processing' | 'completed' | 'failed' | 'accepted' | 'rejected';

export type JobPhase = 'uploaded' | 'processing' | 'reviewing' | 'reprocessing' | 'complete';

export interface ImageEntry {
  relativePath: string;
  filename: string;
  directory: string;
  mimeType: string;
  originalSize: number;
  status: ImageStatus;
  error?: string;
  reviewReason?: string;
  processCount: number;
}

export interface JobState {
  id: string;
  phase: JobPhase;
  createdAt: number;
  basePath: string;
  images: Map<string, ImageEntry>;
  repairPrompt: string;
  model: string;
  concurrency: number;
  folders: string[];
}

export interface JobStats {
  total: number;
  completed: number;
  failed: number;
  pending: number;
  processing: number;
  accepted: number;
  rejected: number;
}

export interface JobSummary {
  id: string;
  phase: JobPhase;
  createdAt: number;
  updatedAt: number;
  model: string;
  imageCount: number;
  stats: JobStats;
}

export interface ProgressEvent {
  type: 'progress' | 'complete' | 'image-done' | 'error';
  jobId: string;
  stats?: JobStats;
  imagePath?: string;
  imageStatus?: ImageStatus;
  error?: string;
}

export interface ImageEntryJSON {
  relativePath: string;
  filename: string;
  directory: string;
  mimeType: string;
  originalSize: number;
  status: ImageStatus;
  error?: string;
  reviewReason?: string;
  processCount: number;
}

export const DEFAULT_REPAIR_PROMPT = `Restore and repair this old photograph. Fix any color degradation, fading, or discoloration. Remove visible scratches, dust spots, creases, and physical damage. Improve overall clarity and sharpness while preserving the original character, composition, and content of the image. Maintain natural, accurate colors and skin tones. Do not add, remove, or alter any subjects or elements in the photo -- only repair existing damage.`;

export const AVAILABLE_MODELS = [
  { id: 'gemini-2.5-flash-image', name: 'Nano Banana', description: 'Stable, fastest, free tier' },
  { id: 'gemini-3.1-flash-image-preview', name: 'Nano Banana 2', description: 'Preview, paid, balanced' },
  { id: 'gemini-3-pro-image-preview', name: 'Nano Banana Pro', description: 'Preview, paid, highest quality' },
] as const;
