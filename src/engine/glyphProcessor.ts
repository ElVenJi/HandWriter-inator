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
  /** Fraction of cell border to ignore (prevents capturing border lines). Default: 0.045 */
  insetFraction?: number;
  /** Minimum ink pixels required to consider a cell non-empty. Default: 4 */
  minInkPixels?: number;
}

export interface DetectedFrame {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Extracts column count hint from filenames like:
 * "HandWriter-inator-plantillas-20cols_261224_190112.pdf" or "01_minusculas_13x20.png".
 */
export function detectColsFromFileName(fileName: string): number | null {
  if (!fileName) return null;
  const colsMatch = fileName.match(/(?:^|[^0-9])(\d{1,2})\s*cols?(?:[^a-zA-Z0-9]|$)/i);
  if (colsMatch) {
    const n = Number(colsMatch[1]);
    if (n >= 1 && n <= 20) return n;
  }
  const gridMatch = fileName.match(/(?:^|[^0-9])\d{1,2}\s*[x×]\s*(\d{1,2})(?:[^0-9]|$)/i);
  if (gridMatch) {
    const n = Number(gridMatch[1]);
    if (n >= 1 && n <= 20) return n;
  }
  return null;
}

function isFrameDarkPixel(r: number, g: number, b: number, a: number): boolean {
  if (a < 180) return false;
  if (isGuideColor(r, g, b)) return false;
  const lum = 0.299 * r + 0.587 * g + 0.114 * b;
  return lum < 125 && Math.abs(b - r) <= 45;
}

/**
 * Detects the outer dark-slate rectangle (#334155) drawn around every template grid.
 * Ignores header text, footer text, cyan guides, and outer page corner marks.
 */
export function detectTemplateFrame(pageCanvas: HTMLCanvasElement): DetectedFrame | null {
  const w = pageCanvas.width;
  const h = pageCanvas.height;
  if (w < 100 || h < 100) return null;

  const ctx = pageCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const yStart = Math.round(h * 0.06);
  const yEnd = Math.round(h * 0.975);
  const xStart = Math.round(w * 0.008);
  const xEnd = Math.round(w * 0.992);
  const bandH = yEnd - yStart;
  const bandW = xEnd - xStart;
  if (bandH <= 20 || bandW <= 20) return null;

  const data = ctx.getImageData(xStart, yStart, bandW, bandH).data;

  // Row projection to find full-width horizontal top & bottom frame borders
  const rowCounts = new Int32Array(bandH);
  let maxRowCount = 0;
  for (let y = 0; y < bandH; y++) {
    let count = 0;
    const rowOff = y * bandW * 4;
    for (let x = 0; x < bandW; x++) {
      const i = rowOff + x * 4;
      if (isFrameDarkPixel(data[i], data[i + 1], data[i + 2], data[i + 3])) {
        count += 1;
      }
    }
    rowCounts[y] = count;
    if (count > maxRowCount) maxRowCount = count;
  }

  const hThreshold = Math.max(Math.round(w * 0.28), Math.round(maxRowCount * 0.72));
  if (maxRowCount < Math.round(w * 0.28)) return null;

  let top = -1;
  let bottom = -1;
  for (let y = 0; y < bandH; y++) {
    if (rowCounts[y] >= hThreshold) {
      top = y;
      break;
    }
  }
  for (let y = bandH - 1; y >= 0; y--) {
    if (rowCounts[y] >= hThreshold) {
      bottom = y;
      break;
    }
  }
  if (top < 0 || bottom < 0 || bottom - top < Math.round(h * 0.08)) return null;

  // Column projection strictly inside [top, bottom] to locate left & right frame borders
  const frameH = bottom - top + 1;
  const colCounts = new Int32Array(bandW);
  for (let y = top; y <= bottom; y++) {
    const rowOff = y * bandW * 4;
    for (let x = 0; x < bandW; x++) {
      const i = rowOff + x * 4;
      if (isFrameDarkPixel(data[i], data[i + 1], data[i + 2], data[i + 3])) {
        colCounts[x] += 1;
      }
    }
  }

  const vThreshold = Math.round(frameH * 0.72);
  let left = -1;
  let right = -1;
  for (let x = 0; x < bandW; x++) {
    if (colCounts[x] >= vThreshold) {
      left = x;
      break;
    }
  }
  for (let x = bandW - 1; x >= 0; x--) {
    if (colCounts[x] >= vThreshold) {
      right = x;
      break;
    }
  }
  if (left < 0 || right < 0 || right - left < Math.round(w * 0.28)) return null;

  return {
    left: xStart + left,
    top: yStart + top,
    right: xStart + right,
    bottom: yStart + bottom,
  };
}

/**
 * Infers the column count (1..20) optically from the outer frame aspect ratio
 * given the known row count of the page.
 */
export function detectTemplateColsFromCanvas(
  pageCanvas: HTMLCanvasElement,
  rows: number
): number | null {
  if (rows <= 0) return null;
  const frame = detectTemplateFrame(pageCanvas);
  if (!frame) return null;

  const frameW = frame.right - frame.left;
  const frameH = frame.bottom - frame.top;
  const cellSize = frameH / rows;
  if (cellSize <= 8) return null;

  const baseRefW =
    pageCanvas.width >= pageCanvas.height ? TEMPLATE_GEOMETRY.height : TEMPLATE_GEOMETRY.width;
  const candidateLabelWidths = [
    (TEMPLATE_GEOMETRY.labelColWidth / baseRefW) * pageCanvas.width, // new compact layout (124)
    (180 / baseRefW) * pageCanvas.width,                             // legacy layout (180)
  ];

  let bestCols: number | null = null;
  let bestErr = Infinity;
  for (const labelW of candidateLabelWidths) {
    const rawCols = (frameW - labelW) / cellSize;
    const cols = Math.round(rawCols);
    if (cols < 1 || cols > 20) continue;
    const err = Math.abs(rawCols / cols - 1);
    if (err <= 0.12 && err < bestErr) {
      bestErr = err;
      bestCols = cols;
    }
  }
  return bestCols;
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
  targetHeight = 240,
  minInkPixels = 4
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

  if (inkCount < minInkPixels || maxX < minX) return null;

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
    insetFraction = 0.045,
    minInkPixels = 4,
  } = options;

  let gridX: number;
  let gridY: number;
  let cellSize: number;

  // Prefer the exact detected outer frame rectangle when consistent with (rows, cols)
  const frame = detectTemplateFrame(pageCanvas);
  const baseRefW =
    pageCanvas.width >= pageCanvas.height ? TEMPLATE_GEOMETRY.height : TEMPLATE_GEOMETRY.width;
  const expectedLabelW = (TEMPLATE_GEOMETRY.labelColWidth / baseRefW) * pageCanvas.width;
  if (frame) {
    const frameW = frame.right - frame.left;
    const frameH = frame.bottom - frame.top;
    const cellFromH = frameH / Math.max(1, rows);
    const derivedGridW = cols * cellFromH;
    const derivedLabelW = frameW - derivedGridW;
    const aspectOk =
      cellFromH > 10 &&
      derivedLabelW > expectedLabelW * 0.4 &&
      derivedLabelW < expectedLabelW * 1.85;
    if (aspectOk) {
      cellSize = cellFromH;
      gridX = frame.right - derivedGridW;
      gridY = frame.top;
    } else {
      const computed = computeTemplateGrid(rows, cols, pageCanvas.width, pageCanvas.height);
      gridX = computed.gridX;
      gridY = computed.gridY;
      cellSize = computed.cellSize;
    }
  } else {
    const computed = computeTemplateGrid(rows, cols, pageCanvas.width, pageCanvas.height);
    gridX = computed.gridX;
    gridY = computed.gridY;
    cellSize = computed.cellSize;
  }

  const inset = Math.max(1, Math.round(cellSize * insetFraction));
  const innerSize = Math.max(16, Math.round(cellSize) - inset * 2);

  // Recompute baseline ratio inside inset cell
  const adjustedBaseline =
    (TEMPLATE_GEOMETRY.baselineRatio * cellSize - inset) / innerSize;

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
      const sx = Math.round(gridX + c * cellSize + inset);
      const sy = Math.round(gridY + r * cellSize + inset);
      cCtx.clearRect(0, 0, innerSize, innerSize);
      cCtx.drawImage(pageCanvas, sx, sy, innerSize, innerSize, 0, 0, innerSize, innerSize);

      const variant = extractGlyphFromCanvas(
        cellCanvas,
        threshold,
        Math.max(0.4, Math.min(0.9, adjustedBaseline)),
        240,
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
  detectedCols: number | null;
  detectedColsSource: 'manifest' | 'optical' | 'filename' | null;
  fileName: string;
}

export interface PdfSliceResult extends SliceResult {
  pageSummaries: string[];
  usedManifest: boolean;
  resolvedCols: number;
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
  targetLongSide = 2480,
  onProgress?: (current: number, total: number) => void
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
    onProgress?.(p, pdf.numPages);
    const page = await pdf.getPage(p);
    const rotation = page.rotate || 0;
    const baseViewport = page.getViewport({ scale: 1, rotation });
    const safeWidth = Math.max(1, baseViewport.width || 595);
    const safeHeight = Math.max(1, baseViewport.height || 842);
    const isLandscape = safeWidth > safeHeight;
    const maxW = isLandscape ? 3508 : 2480;
    const maxH = isLandscape ? 2480 : 3508;
    const rawScale = targetLongSide / Math.max(safeWidth, safeHeight);
    const scale = Math.max(0.25, Math.min(rawScale, maxW / safeWidth, maxH / safeHeight));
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

  let detectedCols: number | null = null;
  let detectedColsSource: 'manifest' | 'optical' | 'filename' | null = null;
  if (manifest && manifest.pages.length === pdf.numPages) {
    detectedCols = manifest.cols;
    detectedColsSource = 'manifest';
  } else if (pageCanvases.length > 0 && pdf.numPages > 1) {
    const firstRows = TEMPLATE_PRESETS[0].chars.length;
    const optical = detectTemplateColsFromCanvas(pageCanvases[0], firstRows);
    if (optical !== null) {
      detectedCols = optical;
      detectedColsSource = 'optical';
    } else {
      const fromName = detectColsFromFileName(file.name);
      if (fromName !== null) {
        detectedCols = fromName;
        detectedColsSource = 'filename';
      }
    }
  } else if (pageCanvases.length > 0) {
    const fromName = detectColsFromFileName(file.name);
    if (fromName !== null) {
      detectedCols = fromName;
      detectedColsSource = 'filename';
    }
  }

  return {
    pageCanvases,
    numPages: pdf.numPages,
    manifest,
    detectedCols,
    detectedColsSource,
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
    resolvedCols: layouts[0]?.cols ?? fallbackOptions.cols,
  };
}

/**
 * Slices a loaded multi-page PDF template asynchronously (1 page per event-loop tick)
 * so the UI never freezes, with progress updates and cancellation support.
 */
export async function sliceLoadedPdfTemplateAsync(
  loaded: LoadedPdfTemplate,
  fallbackOptions: {
    cols: number;
    rowLabels: string[];
    combinations: string[];
    threshold: number;
  },
  onProgress?: (current: number, total: number, pageTitle: string) => void,
  isCancelled?: () => boolean
): Promise<PdfSliceResult | null> {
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
  const totalPages = loaded.pageCanvases.length;

  for (let i = 0; i < totalPages; i++) {
    if (isCancelled?.()) return null;
    const layout = layouts[i];
    onProgress?.(i + 1, totalPages, layout?.title || `Página ${i + 1}`);
    // Yield to browser so spinner / progress bar / slider stay silky smooth
    await new Promise((r) => window.setTimeout(r, 0));
    if (isCancelled?.()) return null;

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

  if (isCancelled?.()) return null;

  return {
    glyphs: mergedGlyphs,
    detectedCells,
    totalCells,
    previewRows,
    pageSummaries,
    usedManifest,
    resolvedCols: layouts[0]?.cols ?? fallbackOptions.cols,
  };
}
