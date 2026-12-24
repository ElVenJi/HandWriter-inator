import JSZip from 'jszip';
import { jsPDF } from 'jspdf';

export interface TemplateLayoutConfig {
  rows: number;
  cols: number;
  rowLabels: string[];
  title?: string;
}

export interface TemplatePdfManifest {
  format: 'handwriter-inator-template-pdf';
  version: 1;
  cols: number;
  pages: { title: string; chars: string[] }[];
}

export interface TemplatePreset {
  id: string;
  fileStem: string;
  buttonLabel: string;
  title: string;
  chars: string[];
}

/**
 * Full preset catalog covering every character supported by HandWriter-inator.
 */
export const TEMPLATE_PRESETS: TemplatePreset[] = [
  {
    id: 'lower-am',
    fileStem: '01_minusculas_a-m',
    buttonLabel: 'a–m',
    title: '01 Minúsculas (a–m)',
    chars: 'abcdefghijklm'.split(''),
  },
  {
    id: 'lower-nz',
    fileStem: '02_minusculas_n-z',
    buttonLabel: 'n–z + ñ',
    title: '02 Minúsculas (n–z + ñ)',
    chars: 'nñopqrstuvwxyz'.split(''),
  },
  {
    id: 'upper-am',
    fileStem: '03_mayusculas_A-M',
    buttonLabel: 'A–M',
    title: '03 Mayúsculas (A–M)',
    chars: 'ABCDEFGHIJKLM'.split(''),
  },
  {
    id: 'upper-nz',
    fileStem: '04_mayusculas_N-Z',
    buttonLabel: 'N–Z + Ñ',
    title: '04 Mayúsculas (N–Z + Ñ)',
    chars: 'NÑOPQRSTUVWXYZ'.split(''),
  },
  {
    id: 'digits',
    fileStem: '05_numeros',
    buttonLabel: 'Números (0–9)',
    title: '05 Números (0–9)',
    chars: '0123456789'.split(''),
  },
  {
    id: 'accents',
    fileStem: '06_acentos',
    buttonLabel: 'Acentos',
    title: '06 Acentos y diéresis',
    chars: 'áéíóúüÁÉÍÓÚÜ'.split(''),
  },
  {
    id: 'punctuation',
    fileStem: '07_puntuacion',
    buttonLabel: 'Puntuación (. , ; : - _)',
    title: '07 Puntuación y guiones',
    chars: ['.', ',', ';', ':', '!', '?', '¡', '¿', '-', '–', '—', '_'],
  },
  {
    id: 'symbols',
    fileStem: '08_simbolos',
    buttonLabel: 'Símbolos ([ " # $ % @ …)',
    title: '08 Símbolos y operadores',
    chars: ['(', ')', '[', ']', '{', '}', '"', "'", '/', '@', '#', '$', '%', '&', '*', '+', '=', '<', '>'],
  },
];

/**
 * Shared proportional layout constants between the browser template generator,
 * the browser slicer, and scripts/generate_template.py.
 * All coordinates are derived deterministically from page dimensions + (rows, cols).
 */
export const TEMPLATE_GEOMETRY = {
  width: 2480,   // A4 portrait @ 300 DPI
  height: 3508,  // A4 portrait @ 300 DPI
  marginX: 56,
  headerHeight: 228,
  footerHeight: 92,
  labelColWidth: 124,
  baselineRatio: 0.72,
  xHeightRatio: 0.36,
  ascenderRatio: 0.14,
  guideColor: '#8AD8F0', // Cyan light — filtered out automatically during slicing
};

export type TemplateOrientation = 'portrait' | 'landscape';

export interface ComputedGrid {
  pageWidth: number;
  pageHeight: number;
  orientation: TemplateOrientation;
  gridX: number;
  gridY: number;
  cellSize: number;
  gridWidth: number;
  gridHeight: number;
  labelX: number;
  labelWidth: number;
}

export function computeTemplateGrid(
  rows: number,
  cols: number,
  pageWidth = TEMPLATE_GEOMETRY.width,
  pageHeight = TEMPLATE_GEOMETRY.height
): ComputedGrid {
  const orientation: TemplateOrientation = pageWidth > pageHeight ? 'landscape' : 'portrait';
  const refLong = TEMPLATE_GEOMETRY.height;
  const refShort = TEMPLATE_GEOMETRY.width;
  const scaleX = pageWidth / (orientation === 'landscape' ? refLong : refShort);
  const scaleY = pageHeight / (orientation === 'landscape' ? refShort : refLong);
  const marginX = Math.round(TEMPLATE_GEOMETRY.marginX * scaleX);
  const headerH = Math.round(TEMPLATE_GEOMETRY.headerHeight * scaleY);
  const footerH = Math.round(TEMPLATE_GEOMETRY.footerHeight * scaleY);
  const labelW = Math.round(TEMPLATE_GEOMETRY.labelColWidth * scaleX);

  const availW = pageWidth - marginX * 2 - labelW;
  const availH = pageHeight - headerH - footerH;
  const cellSize = Math.floor(Math.min(availW / Math.max(1, cols), availH / Math.max(1, rows)));

  const gridWidth = cellSize * cols;
  const gridHeight = cellSize * rows;
  const totalWidth = labelW + gridWidth;
  const startX = Math.floor((pageWidth - totalWidth) / 2);
  const gridX = startX + labelW;
  const gridY = headerH + Math.floor((availH - gridHeight) / 2);

  return {
    pageWidth,
    pageHeight,
    orientation,
    gridX,
    gridY,
    cellSize,
    gridWidth,
    gridHeight,
    labelX: startX,
    labelWidth: labelW,
  };
}

/**
 * Picks A4 portrait or landscape based on whichever produces larger writing cells.
 */
export function pickTemplateOrientation(rows: number, cols: number): {
  orientation: TemplateOrientation;
  width: number;
  height: number;
  cellSize: number;
} {
  const pGrid = computeTemplateGrid(rows, cols, TEMPLATE_GEOMETRY.width, TEMPLATE_GEOMETRY.height);
  const lGrid = computeTemplateGrid(rows, cols, TEMPLATE_GEOMETRY.height, TEMPLATE_GEOMETRY.width);
  if (lGrid.cellSize > pGrid.cellSize) {
    return {
      orientation: 'landscape',
      width: TEMPLATE_GEOMETRY.height,
      height: TEMPLATE_GEOMETRY.width,
      cellSize: lGrid.cellSize,
    };
  }
  return {
    orientation: 'portrait',
    width: TEMPLATE_GEOMETRY.width,
    height: TEMPLATE_GEOMETRY.height,
    cellSize: pGrid.cellSize,
  };
}

export function renderTemplateToCanvas(config: TemplateLayoutConfig): HTMLCanvasElement {
  const { rows, cols, rowLabels, title } = config;
  const best = pickTemplateOrientation(rows, cols);
  const canvas = document.createElement('canvas');
  canvas.width = best.width;
  canvas.height = best.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const grid = computeTemplateGrid(rows, cols, best.width, best.height);

  // Clean white background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle top bar
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(0, 0, canvas.width, 14);

  // Header metadata (compact to maximize cell writing area)
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 50px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title || `HandWriter-inator — Plantilla ${rows}×${cols}`, TEMPLATE_GEOMETRY.marginX, 46);

  ctx.fillStyle = '#475569';
  ctx.font = '28px Inter, Arial, sans-serif';
  ctx.fillText(
    `Cuadrícula: ${rows} filas × ${cols} variantes por carácter  •  Escribe con tinta oscura sobre las líneas guía cian (se borran automáticamente).`,
    TEMPLATE_GEOMETRY.marginX,
    112
  );

  // Alignment corner markers (subtle dark L marks)
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  const m = 42;
  const pad = 28;
  const corners: [number, number, number, number][] = [
    [pad, pad, 1, 1],
    [canvas.width - pad, pad, -1, 1],
    [pad, canvas.height - pad, 1, -1],
    [canvas.width - pad, canvas.height - pad, -1, -1],
  ];
  for (const [cx, cy, dx, dy] of corners) {
    ctx.beginPath();
    ctx.moveTo(cx, cy + dy * m);
    ctx.lineTo(cx, cy);
    ctx.lineTo(cx + dx * m, cy);
    ctx.stroke();
  }

  // Column numbers header
  ctx.fillStyle = '#64748B';
  const colFontSize = Math.max(18, Math.min(28, Math.round(grid.cellSize * 0.2)));
  ctx.font = `bold ${colFontSize}px "JetBrains Mono", monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (let c = 0; c < cols; c++) {
    const cx = grid.gridX + c * grid.cellSize + grid.cellSize / 2;
    ctx.fillText(`#${c + 1}`, cx, grid.gridY - 12);
  }

  // Rows: label cell + drawing cells
  for (let r = 0; r < rows; r++) {
    const y = grid.gridY + r * grid.cellSize;
    const label = rowLabels[r] ?? '';

    // Label background
    ctx.fillStyle = '#F8FAFC';
    ctx.fillRect(grid.labelX, y, grid.labelWidth, grid.cellSize);

    // Row label border
    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(grid.labelX, y, grid.labelWidth, grid.cellSize);

    // Row label text
    ctx.fillStyle = '#0F172A';
    const fontSize = Math.min(72, Math.max(28, Math.round(grid.cellSize * (label.length > 1 ? 0.34 : 0.44))));
    ctx.font = `bold ${fontSize}px "JetBrains Mono", monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label || `F${r + 1}`, grid.labelX + grid.labelWidth / 2, y + grid.cellSize / 2);

    // Drawing cells
    for (let c = 0; c < cols; c++) {
      const x = grid.gridX + c * grid.cellSize;

      // Cyan writing guides (automatically removed during extraction)
      const ascY = y + grid.cellSize * TEMPLATE_GEOMETRY.ascenderRatio;
      const xhY = y + grid.cellSize * TEMPLATE_GEOMETRY.xHeightRatio;
      const baseY = y + grid.cellSize * TEMPLATE_GEOMETRY.baselineRatio;

      ctx.strokeStyle = TEMPLATE_GEOMETRY.guideColor;
      ctx.lineWidth = 2;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(x + 8, ascY);
      ctx.lineTo(x + grid.cellSize - 8, ascY);
      ctx.moveTo(x + 8, xhY);
      ctx.lineTo(x + grid.cellSize - 8, xhY);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x + 8, baseY);
      ctx.lineTo(x + grid.cellSize - 8, baseY);
      ctx.stroke();

      // Subtle outer cell border (also cyan/light blue so borders never pollute ink)
      ctx.strokeStyle = '#60A5FA';
      ctx.lineWidth = 2.2;
      ctx.strokeRect(x, y, grid.cellSize, grid.cellSize);
    }
  }

  // Outer frame in dark slate for clarity
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 3.5;
  ctx.strokeRect(grid.labelX, grid.gridY, grid.labelWidth + grid.gridWidth, grid.gridHeight);

  // Footer
  ctx.fillStyle = '#64748B';
  ctx.font = '24px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(
    'No recortes ni cambies la proporción del archivo al exportarlo desde tu tablet',
    canvas.width / 2,
    canvas.height - 32
  );

  return canvas;
}

export function canvasToBlob(canvas: HTMLCanvasElement, type = 'image/png'): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('No se pudo convertir el canvas a PNG.'));
    }, type);
  });
}

export function downloadTemplatePng(config: TemplateLayoutConfig, filename?: string): void {
  const canvas = renderTemplateToCanvas(config);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename || `plantilla_${config.rows}x${config.cols}.png`;
    a.click();
    URL.revokeObjectURL(url);
  }, 'image/png');
}

export function downloadTemplatePdf(config: TemplateLayoutConfig, filename?: string): void {
  const best = pickTemplateOrientation(config.rows, config.cols);
  const canvas = renderTemplateToCanvas(config);
  const title = config.title || `HandWriter-inator — Plantilla ${config.rows}×${config.cols}`;
  const pdf = new jsPDF({
    orientation: best.orientation,
    unit: 'pt',
    format: 'a4',
  });
  const manifest: TemplatePdfManifest = {
    format: 'handwriter-inator-template-pdf',
    version: 1,
    cols: config.cols,
    pages: [{ title, chars: config.rowLabels }],
  };
  pdf.setProperties({
    title,
    subject: JSON.stringify(manifest),
  });
  const pdfW = pdf.internal.pageSize.getWidth();
  const pdfH = pdf.internal.pageSize.getHeight();
  const pngData = canvas.toDataURL('image/png');
  pdf.addImage(pngData, 'PNG', 0, 0, pdfW, pdfH, undefined, 'FAST');
  pdf.save(filename || `plantilla_${config.rows}x${config.cols}.pdf`);
}

export interface ZipProgressInfo {
  current: number;
  total: number;
  label: string;
}

/**
 * Generates all character template sheets (+ optional combinations sheet)
 * with the requested column count and downloads them as a single .zip archive
 * containing both individual PNGs and one combined multi-page PDF.
 */
export async function downloadAllTemplatesZip(
  cols: number,
  combinations: string[],
  includeCombinations = true,
  onProgress?: (info: ZipProgressInfo) => void
): Promise<number> {
  const safeCols = Math.max(1, Math.min(20, Math.round(cols)));
  const zip = new JSZip();

  const sheets: { filename: string; title: string; chars: string[] }[] = TEMPLATE_PRESETS.map(
    (preset) => ({
      filename: `${preset.fileStem}_${preset.chars.length}x${safeCols}.png`,
      title: `HandWriter-inator — ${preset.title}`,
      chars: preset.chars,
    })
  );

  if (includeCombinations && combinations.length > 0) {
    // Split combinations cleanly if there are many (>16 per page keeps cells large)
    const chunkSize = 16;
    for (let i = 0; i < combinations.length; i += chunkSize) {
      const chunk = combinations.slice(i, i + chunkSize);
      const partIdx = Math.floor(i / chunkSize) + 1;
      const suffix = combinations.length > chunkSize ? `_parte${partIdx}` : '';
      sheets.push({
        filename: `09_combinaciones${suffix}_${chunk.length}x${safeCols}.png`,
        title: `HandWriter-inator — 09 Combinaciones${combinations.length > chunkSize ? ` (parte ${partIdx})` : ''}`,
        chars: chunk,
      });
    }
  }

  const pdfFilename = `HandWriter-inator-plantillas-${safeCols}cols.pdf`;
  const instructionsLines = [
    'HANDWRITER-INATOR — PLANTILLAS COMPLETAS (PNG + PDF)',
    `Columnas / variantes por carácter: ${safeCols}`,
    `Total de hojas: ${sheets.length}`,
    '',
    'ARCHIVOS INCLUIDOS:',
    `- ${pdfFilename}: PDF multipágina listo para abrir y rellenar en Samsung Notes, GoodNotes, Notability, etc.`,
    ...sheets.map((s) => `- ${s.filename}: ${s.chars.join(' ')}`),
    '',
    'CÓMO RELLENARLAS:',
    `1. Abre ${pdfFilename} (recomendado para tablets Samsung / iPad) o importa cada PNG sin recortar.`,
    '2. Escribe en tinta oscura (negro o azul oscuro) apoyando cada carácter sobre la línea cian continua.',
    '3. Varía ligeramente cada casilla #1..#' + safeCols + ' para que el texto final se vea natural.',
    '4. Exporta el PDF (o las imágenes PNG) manteniendo la proporción original y sin borrar las líneas cian.',
    '5. Sube el PDF completo o cada PNG en la pestaña "Canvas a×b" → "Plantilla a × b" → "Subir plantilla (PNG / PDF)".',
  ];
  zip.file('INSTRUCCIONES.txt', instructionsLines.join('\n'));

  const firstOrientation = sheets[0]
    ? pickTemplateOrientation(sheets[0].chars.length, safeCols).orientation
    : 'portrait';

  const pdf = new jsPDF({
    orientation: firstOrientation,
    unit: 'pt',
    format: 'a4',
  });
  const manifest: TemplatePdfManifest = {
    format: 'handwriter-inator-template-pdf',
    version: 1,
    cols: safeCols,
    pages: sheets.map((s) => ({ title: s.title, chars: s.chars })),
  };
  pdf.setProperties({
    title: `HandWriter-inator — Plantillas (${safeCols} variantes)`,
    subject: JSON.stringify(manifest),
  });

  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i];
    onProgress?.({ current: i + 1, total: sheets.length, label: sheet.filename });
    const best = pickTemplateOrientation(sheet.chars.length, safeCols);
    const canvas = renderTemplateToCanvas({
      rows: sheet.chars.length,
      cols: safeCols,
      rowLabels: sheet.chars,
      title: sheet.title,
    });
    const blob = await canvasToBlob(canvas, 'image/png');
    zip.file(sheet.filename, blob);

    if (i > 0) pdf.addPage('a4', best.orientation);
    const pageW = pdf.internal.pageSize.getWidth();
    const pageH = pdf.internal.pageSize.getHeight();
    const pngData = canvas.toDataURL('image/png');
    pdf.addImage(pngData, 'PNG', 0, 0, pageW, pageH, undefined, 'FAST');

    // Yield briefly to keep UI responsive during high-res generation
    await new Promise((r) => window.setTimeout(r, 0));
  }

  zip.file(pdfFilename, pdf.output('blob'));

  const zipBlob = await zip.generateAsync({ type: 'blob' });
  const url = URL.createObjectURL(zipBlob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `HandWriter-inator-plantillas-${safeCols}cols.zip`;
  a.click();
  URL.revokeObjectURL(url);

  return sheets.length;
}
