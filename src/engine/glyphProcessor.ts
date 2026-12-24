import { GlyphStore, GlyphVariant } from '../types/handwriting';
import { pdfjsLib } from './pdfWorker';
import {
  computeTemplateGrid,
  TEMPLATE_GEOMETRY,
  TEMPLATE_PRESETS,
  TemplatePdfManifest,
} from './templateCanvas';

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
 * Slices a rendered template canvas into individual GlyphVariants.
 */
export function sliceTemplateCanvas(
  pageCanvas: HTMLCanvasElement,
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

  const grid = computeTemplateGrid(rows, cols, pageCanvas.width, pageCanvas.height);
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

/**
 * Slices a filled a×b template image into individual GlyphVariants.
 */
export function sliceTemplateImage(
  img: HTMLImageElement,
  options: SliceOptions
): SliceResult {
  const pageCanvas = document.createElement('canvas');
  pageCanvas.width = img.naturalWidth;
  pageCanvas.height = img.naturalHeight;
  const pCtx = pageCanvas.getContext('2d', { willReadFrequently: true });
  if (!pCtx) {
    return { glyphs: {}, detectedCells: 0, totalCells: options.rows * options.cols, previewRows: [] };
  }
  pCtx.drawImage(img, 0, 0);
  return sliceTemplateCanvas(pageCanvas, options);
}

export interface LoadedPdfTemplate {
  pageCanvases: HTMLCanvasElement[];
  numPages: number;
  manifest: TemplatePdfManifest | null;
  fileName: string;
}

export interface PdfSliceResult extends SliceResult {
  pageSummaries: string[];
  usedManifest: boolean;
}

export function parseTemplatePdfManifest(rawSubject: unknown): TemplatePdfManifest | null {
  if (typeof rawSubject !== 'string' || !rawSubject.trim()) return null;
  try {
    const parsed = JSON.parse(rawSubject) as Partial<TemplatePdfManifest>;
    if (
      parsed &&
      parsed.format === 'handwriter-inator-template-pdf' &&
      typeof parsed.cols === 'number' &&
      parsed.cols >= 1 &&
      parsed.cols <= 20 &&
      Array.isArray(parsed.pages) &&
      parsed.pages.length > 0 &&
      parsed.pages.every(
        (p) => p && Array.isArray(p.chars) && p.chars.every((c) => typeof c === 'string')
      )
    ) {
      return {
        format: 'handwriter-inator-template-pdf',
        version: 1,
        cols: Math.round(parsed.cols),
        pages: parsed.pages.map((p) => ({
          title: typeof p.title === 'string' ? p.title : '',
          chars: p.chars,
        })),
      };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * Detects whether a File is a PDF by MIME type, filename extension,
 * or checking its "%PDF-" magic bytes header.
 */
export async function isPdfFile(file: File): Promise<boolean> {
  if (file.type === 'application/pdf') return true;
  if (file.name.toLowerCase().endsWith('.pdf')) return true;
  try {
    const header = new Uint8Array(await file.slice(0, 5).arrayBuffer());
    return (
      header.length >= 5 &&
      header[0] === 0x25 && // %
      header[1] === 0x50 && // P
      header[2] === 0x44 && // D
      header[3] === 0x46 && // F
      header[4] === 0x2d    // -
    );
  } catch {
    return false;
  }
}

/**
 * Loads a filled template PDF (1 or multiple pages) and renders each page
 * to an offscreen canvas with a white background for reliable ink extraction.
 */
export async function loadPdfTemplatePages(
  file: File,
  targetWidth = 1750
): Promise<LoadedPdfTemplate> {
  const arrayBuffer = await file.arrayBuffer();
  const data = new Uint8Array(arrayBuffer);
  const pdf = await pdfjsLib.getDocument({ data }).promise;

  let manifest: TemplatePdfManifest | null = null;
  try {
    const meta = await pdf.getMetadata();
    const info = meta.info as Record<string, unknown> | undefined;
    manifest = parseTemplatePdfManifest(info?.Subject);
  } catch {
    manifest = null;
  }

  const pageCanvases: HTMLCanvasElement[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const rotation = page.rotate || 0;
    const baseViewport = page.getViewport({ scale: 1, rotation });
    const safeWidth = Math.max(1, baseViewport.width || 595);
    const safeHeight = Math.max(1, baseViewport.height || 842);
    const rawScale = targetWidth / safeWidth;
    const maxScaleByW = 2480 / safeWidth;
    const maxScaleByH = 3508 / safeHeight;
    const scale = Math.max(0.25, Math.min(rawScale, maxScaleByW, maxScaleByH));
    const viewport = page.getViewport({ scale, rotation });

    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(viewport.width));
    canvas.height = Math.max(1, Math.round(viewport.height));
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) {
      pageCanvases.push(canvas);
      continue;
    }

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    await page.render({
      canvasContext: ctx,
      viewport,
    }).promise;

    pageCanvases.push(canvas);
  }

  return {
    pageCanvases,
    numPages: pdf.numPages,
    manifest,
    fileName: file.name,
  };
}

/**
 * Resolves each PDF page's (cols, rowLabels) either from its embedded manifest
 * or by matching the standard HandWriter-inator preset order.
 */
export function resolvePdfPageLayouts(
  numPages: number,
  manifest: TemplatePdfManifest | null,
  fallbackOptions: { cols: number; rowLabels: string[]; combinations: string[] }
): { layouts: { title: string; cols: number; chars: string[] }[]; usedManifest: boolean } {
  if (manifest && manifest.pages.length === numPages) {
    return {
      layouts: manifest.pages.map((p, idx) => ({
        title: p.title || `Página ${idx + 1}`,
        cols: manifest.cols,
        chars: p.chars,
      })),
      usedManifest: true,
    };
  }

  if (numPages === 1) {
    return {
      layouts: [
        {
          title: 'Página 1',
          cols: fallbackOptions.cols,
          chars: fallbackOptions.rowLabels,
        },
      ],
      usedManifest: false,
    };
  }

  const layouts: { title: string; cols: number; chars: string[] }[] = [];
  const comboChunkSize = 16;
  for (let i = 0; i < numPages; i++) {
    if (i < TEMPLATE_PRESETS.length) {
      const preset = TEMPLATE_PRESETS[i];
      layouts.push({
        title: preset.title,
        cols: fallbackOptions.cols,
        chars: preset.chars,
      });
    } else {
      const comboPageIdx = i - TEMPLATE_PRESETS.length;
      const start = comboPageIdx * comboChunkSize;
      const chunk = fallbackOptions.combinations.slice(start, start + comboChunkSize);
      layouts.push({
        title: `Combinaciones (parte ${comboPageIdx + 1})`,
        cols: fallbackOptions.cols,
        chars: chunk,
      });
    }
  }
  return { layouts, usedManifest: false };
}

export function sliceLoadedPdfTemplate(
  loaded: LoadedPdfTemplate,
  fallbackOptions: {
    cols: number;
    rowLabels: string[];
    combinations: string[];
    threshold: number;
  }
): PdfSliceResult {
  const { layouts, usedManifest } = resolvePdfPageLayouts(
    loaded.numPages,
    loaded.manifest,
    fallbackOptions
  );

  const mergedGlyphs: GlyphStore = {};
  const previewRows: { label: string; variants: GlyphVariant[] }[] = [];
  const pageSummaries: string[] = [];
  let detectedCells = 0;
  let totalCells = 0;

  for (let i = 0; i < loaded.pageCanvases.length; i++) {
    const layout = layouts[i];
    if (!layout || layout.chars.length === 0) {
      pageSummaries.push(`Pág. ${i + 1}: sin mapeo de caracteres`);
      continue;
    }

    const res = sliceTemplateCanvas(loaded.pageCanvases[i], {
      rows: layout.chars.length,
      cols: layout.cols,
      rowLabels: layout.chars,
      threshold: fallbackOptions.threshold,
    });

    for (const [k, list] of Object.entries(res.glyphs)) {
      mergedGlyphs[k] = [...(mergedGlyphs[k] ?? []), ...list];
    }
    previewRows.push(...res.previewRows);
    detectedCells += res.detectedCells;
    totalCells += res.totalCells;
    pageSummaries.push(
      `Pág. ${i + 1} (${layout.title}): ${res.detectedCells}/${res.totalCells}`
    );
  }

  return {
    glyphs: mergedGlyphs,
    detectedCells,
    totalCells,
    previewRows,
    pageSummaries,
    usedManifest,
  };
}
