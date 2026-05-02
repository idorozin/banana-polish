export interface ImageAdjustments {
  rotation: number;
  brightness: number;
  contrast: number;
}

export const DEFAULT_ADJUSTMENTS: ImageAdjustments = {
  rotation: 0,
  brightness: 100,
  contrast: 100,
};

const adjustmentsByPath = new Map<string, ImageAdjustments>();
let lastRotation = 0;

export function getAdjustments(path: string): ImageAdjustments {
  const stored = adjustmentsByPath.get(path);
  if (stored) return { ...stored };
  return { ...DEFAULT_ADJUSTMENTS, rotation: lastRotation };
}

export function setAdjustments(path: string, adj: ImageAdjustments): void {
  adjustmentsByPath.set(path, { ...adj });
  lastRotation = adj.rotation;
}

export function clearAdjustments(path: string): void {
  adjustmentsByPath.delete(path);
}

export function clearAllAdjustments(): void {
  adjustmentsByPath.clear();
  lastRotation = 0;
}

export function getAllAdjustments(): Record<string, ImageAdjustments> {
  const out: Record<string, ImageAdjustments> = {};
  for (const [path, adj] of adjustmentsByPath.entries()) {
    if (adj.rotation === 0 && adj.brightness === 100 && adj.contrast === 100) continue;
    out[path] = { ...adj };
  }
  return out;
}

export function isAdjusted(adj: ImageAdjustments): boolean {
  return adj.rotation !== 0 || adj.brightness !== 100 || adj.contrast !== 100;
}
