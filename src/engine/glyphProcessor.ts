import { GlyphStore, GlyphVariant } from '../types/handwriting';
import { computeTemplateGrid, TEMPLATE_GEOMETRY } from './templateCanvas';

export interface SliceOptions {
  rows: number;
  cols: number;
  rowLabels: string[];
  /** Luminance threshold (0..255). Darker pixels become ink. Default: 195 */
  threshold?: number;
  /** Fraction of cell border to ignore (prevents capturing border lines). Default: 0.055 */
  insetFraction?: number;
  /** Minimum ink pixels required to consider a cell non-empty. Default: 24 */
  minInkPixels?: number;
}

export interface SliceResult {
  glyphs: GlyphStore;
  detectedCells: number;
  totalCells: number;
  previewRows: { label: string; variants: GlyphVariant[] }[];
}

function isGuideColor(r: number, g: number, b: number): boolean {
  // Detects light cyan / blue guide lines printed on templates:
  // high blue & green relative to red.
  const cyanDominance = Math.min(g, b) - r;
  if (cyanDominance > 22 && b > 140) return true;
  // Also ignore light slate-blue outer cell borders (#60A5FA)
  if (b - r > 55 && b > 165 && g > 120) return true;
  return false;
}

/**
 * Extracts ink from an RGBA canvas cell into a transparent PNG trimmed horizontally
 * while preserving the vertical box so baseline alignment stays natural.
 */
export function extractGlyphFromCanvas(
  source: HTMLCanvasElement,
  threshold = 195,
  baselineRatio = TEMPLATE_GEOMETRY.baselineRatio,
  targetHeight = 112,
  minInkPixels = 20
): GlyphVariant | null {
  const w = source.width;
  const h = source.height;
  const ctx = source.getContext('2d', { willReadFrequently: true });
  if (!ctx || w <= 0 || h <= 0) return null;

  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;

  const alphaMap = new Uint8Array(w * h);
  let inkCount = 0;
  let minX = w;
  let maxX = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const r = data[idx];
      const g = data[idx + 1];
      const b = data[idx + 2];
      const a = data[idx + 3];

      if (a < 20) continue;

      // Skip cyan/blue printed template guides
      if (isGuideColor(r, g, b)) continue;

      const luminance = 0.299 * r + 0.587 * g + 0.114 * b;
      if (luminance < threshold) {
        // Soft anti-aliased alpha ramp near threshold
        const strength = Math.max(0, Math.min(1, (threshold - luminance) / Math.max(25, threshold * 0.45)));
        const outAlpha = Math.round(strength * (a / 255) * 255);
        if (outAlpha > 18) {
          alphaMap[y * w + x] = outAlpha;
          inkCount += 1;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
        }
      }
    }
  }

  if (inkCount < minInkPixels || maxX <= minX) return null;

  const padX = Math.max(4, Math.round(w * 0.05));
  const cropX = Math.max(0, minX - padX);
  const cropW = Math.min(w - cropX, maxX - minX + 1 + padX * 2);

  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = cropW;
  rawCanvas.height = h;
  const rawCtx = rawCanvas.getContext('2d');
  if (!rawCtx) return null;

  const outData = rawCtx.createImageData(cropW, h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < cropW; x++) {
      const srcAlpha = alphaMap[y * w + (cropX + x)];
      if (srcAlpha > 0) {
        const di = (y * cropW + x) * 4;
        outData.data[di] = 0;
        outData.data[di + 1] = 0;
        outData.data[di + 2] = 0;
        outData.data[di + 3] = srcAlpha;
      }
    }
  }
  rawCtx.putImageData(outData, 0, 0);

  // Normalize height so user glyphs and default pool glyphs scale consistently
  const scale = targetHeight / h;
  const normW = Math.max(24, Math.round(cropW * scale));
  const normCanvas = document.createElement('canvas');
  normCanvas.width = normW;
  normCanvas.height = targetHeight;
  const normCtx = normCanvas.getContext('2d');
  if (!normCtx) return null;

  normCtx.imageSmoothingEnabled = true;
  normCtx.imageSmoothingQuality = 'high';
  normCtx.drawImage(rawCanvas, 0, 0, normW, targetHeight);

  return {
    id: `usr_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    dataUrl: normCanvas.toDataURL('image/png'),
    width: normW,
    height: targetHeight,
    baselineRatio,
    createdAt: Date.now(),
  };
}

/**
 * Slices a filled a×b template image into individual GlyphVariants.
 */
export function sliceTemplateImage(
  img: HTMLImageElement,
  options: SliceOptions
): SliceResult {
  const {
    rows,
    cols,
    rowLabels,
    threshold = 195,
    insetFraction = 0.055,
    minInkPixels = 24,
  } = options;

  const pageCanvas = document.createElement('canvas');
  pageCanvas.width = img.naturalWidth;
  pageCanvas.height = img.naturalHeight;
  const pCtx = pageCanvas.getContext('2d', { willReadFrequently: true });
  if (!pCtx) {
    return { glyphs: {}, detectedCells: 0, totalCells: rows * cols, previewRows: [] };
  }
  pCtx.drawImage(img, 0, 0);

  const grid = computeTemplateGrid(rows, cols, img.naturalWidth, img.naturalHeight);
  const inset = Math.round(grid.cellSize * insetFraction);
  const innerSize = Math.max(16, grid.cellSize - inset * 2);

  // Recompute baseline ratio inside inset cell
  const adjustedBaseline =
    (TEMPLATE_GEOMETRY.baselineRatio * grid.cellSize - inset) / innerSize;

  const glyphs: GlyphStore = {};
  const previewRows: { label: string; variants: GlyphVariant[] }[] = [];
  let detectedCells = 0;

  const cellCanvas = document.createElement('canvas');
  cellCanvas.width = innerSize;
  cellCanvas.height = innerSize;
  const cCtx = cellCanvas.getContext('2d', { willReadFrequently: true });

  for (let r = 0; r < rows; r++) {
    const label = (rowLabels[r] ?? '').trim();
    if (!label) continue;

    const rowVariants: GlyphVariant[] = [];
    for (let c = 0; c < cols; c++) {
      if (!cCtx) continue;
      const sx = grid.gridX + c * grid.cellSize + inset;
      const sy = grid.gridY + r * grid.cellSize + inset;
      cCtx.clearRect(0, 0, innerSize, innerSize);
      cCtx.drawImage(pageCanvas, sx, sy, innerSize, innerSize, 0, 0, innerSize, innerSize);

      const variant = extractGlyphFromCanvas(
        cellCanvas,
        threshold,
        Math.max(0.4, Math.min(0.9, adjustedBaseline)),
        112,
        minInkPixels
      );
      if (variant) {
        rowVariants.push(variant);
        detectedCells += 1;
      }
    }

    if (rowVariants.length > 0) {
      glyphs[label] = [...(glyphs[label] ?? []), ...rowVariants];
    }
    previewRows.push({ label, variants: rowVariants });
  }

  return {
    glyphs,
    detectedCells,
    totalCells: rows * cols,
    previewRows,
  };
}
