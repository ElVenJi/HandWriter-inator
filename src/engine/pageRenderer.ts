import {
  LayoutToken,
  PAGE_DIMENSIONS,
  PaperStyle,
  RenderSettings,
} from '../types/handwriting';
import { signedRngAt } from './prng';

const imageCache = new Map<string, HTMLImageElement>();
const tintedCache = new Map<string, HTMLCanvasElement>();

function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  const existing = imageCache.get(dataUrl);
  if (existing && existing.complete) return Promise.resolve(existing);
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      imageCache.set(dataUrl, img);
      resolve(img);
    };
    img.onerror = (e) => reject(e);
    img.src = dataUrl;
  });
}

export async function preloadTokenImages(tokens: LayoutToken[]): Promise<void> {
  const uniqueUrls = new Set<string>();
  for (const t of tokens) {
    if (t.kind === 'glyph' && t.variant?.dataUrl) {
      uniqueUrls.add(t.variant.dataUrl);
    }
  }
  await Promise.all(
    Array.from(uniqueUrls).map((url) =>
      loadImage(url).catch(() => undefined)
    )
  );
}

function getTintedCanvas(
  id: string,
  dataUrl: string,
  inkColor: string,
  strokeWeight = 1.0,
  isUserGlyph = false
): HTMLCanvasElement | null {
  const sw = Math.max(0.4, Math.min(2.2, Number(strokeWeight.toFixed(1))));
  const key = `${id}|${inkColor}|${isUserGlyph ? sw.toFixed(1) : 'def'}`;
  const cached = tintedCache.get(key);
  if (cached) return cached;

  const img = imageCache.get(dataUrl);
  if (!img || !img.complete || img.naturalWidth === 0) return null;

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: isUserGlyph && sw < 0.98 });
  if (!ctx) return null;

  if (isUserGlyph && sw > 1.02) {
    // Smooth radial dilation to thicken user-drawn ink strokes
    const radius = (sw - 1) * 2.8;
    const pad = Math.ceil(radius) + 2;
    canvas.width = img.naturalWidth + pad * 2;
    canvas.height = img.naturalHeight + pad * 2;
    const steps = 12;
    ctx.drawImage(img, pad, pad);
    for (let i = 0; i < steps; i++) {
      const ang = (i / steps) * Math.PI * 2;
      ctx.drawImage(img, pad + Math.cos(ang) * radius, pad + Math.sin(ang) * radius);
    }
  } else {
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    ctx.drawImage(img, 0, 0);

    if (isUserGlyph && sw < 0.98) {
      // Gentle alpha curve thinning for user-drawn strokes
      const gamma = 1 / Math.max(0.35, sw);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const d = imgData.data;
      for (let i = 3; i < d.length; i += 4) {
        if (d[i] > 0) {
          const norm = d[i] / 255;
          d[i] = Math.round(Math.pow(norm, gamma) * 255);
        }
      }
      ctx.putImageData(imgData, 0, 0);
    }
  }

  ctx.globalCompositeOperation = 'source-in';
  ctx.fillStyle = inkColor;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Prevent unbounded growth
  if (tintedCache.size > 2500) {
    tintedCache.clear();
  }
  tintedCache.set(key, canvas);
  return canvas;
}

export function clearTintedCache(): void {
  tintedCache.clear();
}

interface PlacedItem {
  token: LayoutToken;
  x: number;
  width: number;
}

interface PageLine {
  lineNumber: number;
  baselineY: number;
  items: PlacedItem[];
}

export interface RenderedPage {
  pageIndex: number;
  width: number;
  height: number;
  lines: PageLine[];
}

function measureTokenWidth(token: LayoutToken, settings: RenderSettings): number {
  const spaceBase = settings.fontSize * 0.34 * settings.wordSpacing;
  if (token.kind === 'space') {
    return spaceBase * (token.text.length === 4 ? 3 : 1);
  }
  if (token.kind === 'missing') {
    return settings.fontSize * 0.56 + settings.letterSpacing;
  }
  if (token.kind === 'glyph' && token.variant) {
    const aspect = token.variant.width / Math.max(1, token.variant.height);
    // Keep slight horizontal breathing room tighter than raw canvas box
    return settings.fontSize * aspect * 0.88 + settings.letterSpacing;
  }
  return 0;
}

/**
 * Splits tokens into words and wraps them neatly across multiple pages.
 */
export function layoutPages(tokens: LayoutToken[], settings: RenderSettings): RenderedPage[] {
  const dims = PAGE_DIMENSIONS[settings.pageSize];
  const contentWidth = Math.max(180, dims.width - settings.marginLeft - settings.marginRight);
  const lineStep = settings.fontSize * settings.lineHeight;
  const maxBaselineY = dims.height - settings.marginBottom;

  const pages: RenderedPage[] = [];
  let currentLines: PageLine[] = [];
  let lineNumber = 0;
  let cursorY = settings.marginTop + settings.fontSize * 0.85;
  let cursorX = settings.marginLeft;
  let currentItems: PlacedItem[] = [];

  const pushLine = () => {
    currentLines.push({
      lineNumber,
      baselineY: cursorY,
      items: currentItems,
    });
    currentItems = [];
    lineNumber += 1;
    cursorX = settings.marginLeft;
    cursorY += lineStep;
    if (cursorY > maxBaselineY) {
      pages.push({
        pageIndex: pages.length,
        width: dims.width,
        height: dims.height,
        lines: currentLines,
      });
      currentLines = [];
      cursorY = settings.marginTop + settings.fontSize * 0.85;
    }
  };

  // Group contiguous non-space/non-newline tokens into words for clean wrapping
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i];

    if (token.kind === 'newline') {
      pushLine();
      i += 1;
      continue;
    }

    if (token.kind === 'space') {
      const w = measureTokenWidth(token, settings);
      if (cursorX > settings.marginLeft && cursorX + w <= settings.marginLeft + contentWidth) {
        currentItems.push({ token, x: cursorX, width: w });
        cursorX += w;
      }
      i += 1;
      continue;
    }

    // Collect full word
    const word: { token: LayoutToken; width: number }[] = [];
    let wordWidth = 0;
    while (i < tokens.length && tokens[i].kind !== 'space' && tokens[i].kind !== 'newline') {
      const w = measureTokenWidth(tokens[i], settings);
      word.push({ token: tokens[i], width: w });
      wordWidth += w;
      i += 1;
    }

    // Wrap word if it doesn't fit on current line
    if (cursorX > settings.marginLeft && cursorX + wordWidth > settings.marginLeft + contentWidth) {
      pushLine();
    }

    for (const part of word) {
      // Break extremely long words gracefully
      if (
        cursorX > settings.marginLeft &&
        cursorX + part.width > settings.marginLeft + contentWidth
      ) {
        pushLine();
      }
      currentItems.push({ token: part.token, x: cursorX, width: part.width });
      cursorX += part.width;
    }
  }

  if (currentItems.length > 0 || currentLines.length === 0) {
    currentLines.push({
      lineNumber,
      baselineY: cursorY,
      items: currentItems,
    });
  }
  if (currentLines.length > 0) {
    pages.push({
      pageIndex: pages.length,
      width: dims.width,
      height: dims.height,
      lines: currentLines,
    });
  }

  return pages;
}

function drawPaperBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  paperStyle: PaperStyle,
  settings: RenderSettings
) {
  const isDarkPaper = paperStyle === 'dark-grid' || paperStyle === 'dark-lined';
  const bgMap: Record<PaperStyle, string> = {
    lined: '#FFFFFF',
    grid: '#FFFFFF',
    dotted: '#FFFFFF',
    blank: '#FFFFFF',
    cream: '#FAF6EE',
    'dark-grid': '#1B1F26',
    'dark-lined': '#1B1F26',
  };

  ctx.fillStyle = bgMap[paperStyle];
  ctx.fillRect(0, 0, width, height);

  const lineStep = settings.fontSize * settings.lineHeight;
  const firstBaseline = settings.marginTop + settings.fontSize * 0.85;

  if (paperStyle === 'lined' || paperStyle === 'cream' || paperStyle === 'dark-lined') {
    ctx.strokeStyle = isDarkPaper ? 'rgba(130, 160, 200, 0.16)' : 'rgba(120, 160, 200, 0.34)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let y = firstBaseline; y < height - settings.marginBottom + 16; y += lineStep) {
      const py = Math.round(y) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    }
    ctx.stroke();

    // Subtle left margin vertical rule
    ctx.strokeStyle = isDarkPaper ? 'rgba(220, 110, 110, 0.22)' : 'rgba(215, 110, 110, 0.32)';
    ctx.beginPath();
    const mx = Math.round(settings.marginLeft - 14) + 0.5;
    ctx.moveTo(mx, 0);
    ctx.lineTo(mx, height);
    ctx.stroke();
  } else if (paperStyle === 'grid' || paperStyle === 'dark-grid') {
    const gridSize = Math.max(18, Math.round(lineStep / 2));
    ctx.strokeStyle = isDarkPaper ? 'rgba(140, 165, 195, 0.12)' : 'rgba(130, 160, 190, 0.22)';
    ctx.lineWidth = 0.9;
    ctx.beginPath();
    for (let x = 0; x < width; x += gridSize) {
      const px = Math.round(x) + 0.5;
      ctx.moveTo(px, 0);
      ctx.lineTo(px, height);
    }
    for (let y = 0; y < height; y += gridSize) {
      const py = Math.round(y) + 0.5;
      ctx.moveTo(0, py);
      ctx.lineTo(width, py);
    }
    ctx.stroke();
  } else if (paperStyle === 'dotted') {
    const dotStep = Math.max(18, Math.round(lineStep / 2));
    ctx.fillStyle = 'rgba(120, 138, 158, 0.42)';
    for (let y = dotStep; y < height - 10; y += dotStep) {
      for (let x = dotStep; x < width - 10; x += dotStep) {
        ctx.beginPath();
        ctx.arc(x, y, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

export function renderPageToCanvas(
  canvas: HTMLCanvasElement,
  page: RenderedPage,
  settings: RenderSettings,
  renderScale = 1
): void {
  const targetW = Math.round(page.width * renderScale);
  const targetH = Math.round(page.height * renderScale);
  if (canvas.width !== targetW) canvas.width = targetW;
  if (canvas.height !== targetH) canvas.height = targetH;

  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.save();
  ctx.scale(renderScale, renderScale);

  drawPaperBackground(ctx, page.width, page.height, settings.paperStyle, settings);

  const usableWidth = Math.max(1, page.width - settings.marginLeft - settings.marginRight);

  for (const line of page.lines) {
    // Organic per-line wave parameters
    const phase1 = signedRngAt(settings.seed, line.lineNumber, 1, 303) * Math.PI;
    const phase2 = signedRngAt(settings.seed, line.lineNumber, 2, 307) * Math.PI;
    const driftSlope = signedRngAt(settings.seed, line.lineNumber, 3, 311) * settings.lineDrift;

    for (const item of line.items) {
      const { token, x, width } = item;
      if (token.kind === 'space' || token.kind === 'newline') continue;

      const t = (x - settings.marginLeft) / usableWidth; // 0..1 across line
      const waveY =
        Math.sin(t * Math.PI * 1.45 + phase1) * settings.lineCurvature * 0.72 +
        Math.sin(t * Math.PI * 3.1 + phase2) * settings.lineCurvature * 0.28;
      const driftY = (t - 0.5) * driftSlope * 2;

      const jx = signedRngAt(settings.seed, token.sourceLine, token.sourceIndex, 11) * settings.jitterX;
      const jy = signedRngAt(settings.seed, token.sourceLine, token.sourceIndex, 23) * settings.jitterY;
      const rotDeg =
        signedRngAt(settings.seed, token.sourceLine, token.sourceIndex, 37) * settings.rotationJitter;
      const scaleMod =
        1 + signedRngAt(settings.seed, token.sourceLine, token.sourceIndex, 53) * settings.scaleJitter;

      const baselineY = line.baselineY + waveY + driftY + jy;

      if (token.kind === 'missing') {
        if (!settings.showMissingMarkers) continue;
        ctx.save();
        const boxH = settings.fontSize * 0.78;
        const boxW = Math.max(12, width - settings.letterSpacing);
        const topY = baselineY - boxH * 0.85;
        ctx.fillStyle = 'rgba(217, 119, 6, 0.14)';
        ctx.strokeStyle = 'rgba(217, 119, 6, 0.78)';
        ctx.lineWidth = 1.2;
        ctx.setLineDash([3, 2]);
        ctx.fillRect(x + jx, topY, boxW, boxH);
        ctx.strokeRect(x + jx, topY, boxW, boxH);
        ctx.setLineDash([]);
        ctx.fillStyle = '#B45309';
        ctx.font = `600 ${Math.max(11, Math.round(settings.fontSize * 0.48))}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(token.text, x + jx + boxW / 2, topY + boxH / 2 + 1);
        ctx.restore();
        continue;
      }

      if (token.kind === 'glyph' && token.variant) {
        const tinted = getTintedCanvas(
          token.variant.id,
          token.variant.dataUrl,
          settings.inkColor,
          settings.strokeWeight,
          token.source === 'user'
        );
        if (!tinted) continue;

        const drawH = settings.fontSize * scaleMod;
        const aspect = tinted.width / Math.max(1, tinted.height);
        const drawW = drawH * aspect;
        const anchorX = x + jx + width / 2;
        const anchorY = baselineY;

        ctx.save();
        ctx.globalAlpha = Math.max(0.25, Math.min(1, settings.inkOpacity));
        ctx.translate(anchorX, anchorY);
        ctx.rotate((rotDeg * Math.PI) / 180);
        // Align variant's baselineRatio to anchorY
        const offsetY = -drawH * token.variant.baselineRatio;
        ctx.drawImage(tinted, -drawW / 2, offsetY, drawW, drawH);
        ctx.restore();
      }
    }
  }

  ctx.restore();
}
