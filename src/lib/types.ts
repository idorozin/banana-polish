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
  repairOptions?: RepairOptions;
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

export const DEFAULT_REPAIR_PROMPT = `שחזר ותקן את התמונה הישנה הזו. תקן דהיית צבעים, הצהבה ושינויי גוון. הסר שריטות נראות לעין, כתמי אבק, קמטים ונזק פיזי. שפר את החדות והבהירות הכללית תוך שמירה על האופי המקורי, ההרכב והתוכן של התמונה. שמור על צבעים טבעיים ומדויקים וגווני עור אותנטיים. אין להוסיף, להסיר או לשנות נושאים או אלמנטים בתמונה — רק לתקן נזק קיים. לא לשנות כלל את האנשים\\דמויות בתמונה`;

export const AVAILABLE_MODELS = [
  { id: 'gemini-2.5-flash-image', name: 'Nano Banana', description: 'Stable, fastest, free tier' },
  { id: 'gemini-3.1-flash-image-preview', name: 'Nano Banana 2', description: 'Preview, paid, balanced' },
  { id: 'gemini-3-pro-image-preview', name: 'Nano Banana Pro', description: 'Preview, paid, highest quality' },
] as const;

// Only MINIMAL and HIGH are documented for image models (gemini-3.1-flash-image-preview).
// Pro image is implicit-thinking — no level knob exposed by the API.
export type ThinkingLevel = 'MINIMAL' | 'HIGH';
export const THINKING_LEVELS: ThinkingLevel[] = ['MINIMAL', 'HIGH'];

export type ImageSize = '512' | '1K' | '2K' | '4K';
export const IMAGE_SIZES: ImageSize[] = ['512', '1K', '2K', '4K'];

// 'auto' is a UI sentinel — when picked, we omit aspectRatio from the API call
// so the model decides based on the input image (right behavior for image repair).
export type AspectRatio =
  | 'auto'
  | '1:1'
  | '2:3' | '3:2'
  | '3:4' | '4:3'
  | '4:5' | '5:4'
  | '9:16' | '16:9'
  | '21:9'
  | '1:4' | '4:1'
  | '1:8' | '8:1';
export const ASPECT_RATIOS: AspectRatio[] = [
  'auto',
  '1:1',
  '2:3', '3:2',
  '3:4', '4:3',
  '4:5', '5:4',
  '9:16', '16:9',
  '21:9',
  '1:4', '4:1',
  '1:8', '8:1',
];

// Per-model option lists. Empty array => the knob doesn't apply to this model.
// Sources: ai.google.dev/gemini-api/docs/image-generation, ai.google.dev/gemini-api/docs/gemini-3
export interface ModelCapabilities {
  thinkingLevels: ThinkingLevel[];
  imageSizes: ImageSize[];
  aspectRatios: AspectRatio[];
  temperature: boolean;
}

export const MODEL_CAPABILITIES: Record<string, ModelCapabilities> = {
  // 2.5 Flash Image: aspectRatio supported; no thinking knob, no imageSize knob.
  'gemini-2.5-flash-image': {
    thinkingLevels: [],
    imageSizes: [],
    aspectRatios: ASPECT_RATIOS,
    temperature: true,
  },
  // 3.1 Flash Image Preview: thinkingLevel is "minimal" or "high" only; imageSize includes 512.
  'gemini-3.1-flash-image-preview': {
    thinkingLevels: ['MINIMAL', 'HIGH'],
    imageSizes: ['512', '1K', '2K', '4K'],
    aspectRatios: ASPECT_RATIOS,
    temperature: true,
  },
  // 3 Pro Image Preview: thinking is implicit (no API knob); imageSize 1K/2K/4K.
  // Pro is the only image model that also supports tools: [{googleSearch: {}}], not exposed here.
  'gemini-3-pro-image-preview': {
    thinkingLevels: [],
    imageSizes: ['1K', '2K', '4K'],
    aspectRatios: ASPECT_RATIOS,
    temperature: true,
  },
};

export function getModelCapabilities(modelId: string): ModelCapabilities {
  return MODEL_CAPABILITIES[modelId] ?? {
    thinkingLevels: [],
    imageSizes: [],
    aspectRatios: ASPECT_RATIOS,
    temperature: true,
  };
}

export interface RepairOptions {
  thinkingLevel?: ThinkingLevel;
  imageSize?: ImageSize;
  aspectRatio?: AspectRatio;
  temperature?: number;
}
