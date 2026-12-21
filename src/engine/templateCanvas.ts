export interface TemplateLayoutConfig {
  rows: number;
  cols: number;
  rowLabels: string[];
  title?: string;
}

/**
 * Shared proportional layout constants between the browser template generator,
 * the browser slicer, and scripts/generate_template.py.
 * All coordinates are derived deterministically from page dimensions + (rows, cols).
 */
export const TEMPLATE_GEOMETRY = {
  width: 2480,   // A4 @ 300 DPI
  height: 3508,  // A4 @ 300 DPI
  marginX: 120,
  headerHeight: 340,
  footerHeight: 150,
  labelColWidth: 180,
  baselineRatio: 0.72,
  xHeightRatio: 0.36,
  ascenderRatio: 0.14,
  guideColor: '#8AD8F0', // Cyan light — filtered out automatically during slicing
};

export interface ComputedGrid {
  pageWidth: number;
  pageHeight: number;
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
  const scaleX = pageWidth / TEMPLATE_GEOMETRY.width;
  const scaleY = pageHeight / TEMPLATE_GEOMETRY.height;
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
    gridX,
    gridY,
    cellSize,
    gridWidth,
    gridHeight,
    labelX: startX,
    labelWidth: labelW,
  };
}

export function renderTemplateToCanvas(config: TemplateLayoutConfig): HTMLCanvasElement {
  const { rows, cols, rowLabels, title } = config;
  const canvas = document.createElement('canvas');
  canvas.width = TEMPLATE_GEOMETRY.width;
  canvas.height = TEMPLATE_GEOMETRY.height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const grid = computeTemplateGrid(rows, cols);

  // Clean white background
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Subtle top bar
  ctx.fillStyle = '#1E293B';
  ctx.fillRect(0, 0, canvas.width, 16);

  // Header metadata
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 58px Inter, Arial, sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(title || `HandWriter-inator — Plantilla ${rows}×${cols}`, TEMPLATE_GEOMETRY.marginX, 66);

  ctx.fillStyle = '#475569';
  ctx.font = '32px Inter, Arial, sans-serif';
  ctx.fillText(
    'Escribe un trazo por casilla con tinta oscura (negro/azul) sobre las líneas guía cian.',
    TEMPLATE_GEOMETRY.marginX,
    144
  );
  ctx.fillText(
    `Cuadrícula: ${rows} filas × ${cols} variantes por carácter  •  Las guías cian se borran automáticamente al subir la imagen.`,
    TEMPLATE_GEOMETRY.marginX,
    194
  );

  // Alignment corner markers (subtle dark L marks)
  ctx.strokeStyle = '#334155';
  ctx.lineWidth = 4;
  const m = 48;
  const pad = 42;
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
  ctx.font = 'bold 28px "JetBrains Mono", monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  for (let c = 0; c < cols; c++) {
    const cx = grid.gridX + c * grid.cellSize + grid.cellSize / 2;
    ctx.fillText(`#${c + 1}`, cx, grid.gridY - 18);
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
    const fontSize = Math.min(82, Math.max(36, Math.round(grid.cellSize * (label.length > 1 ? 0.34 : 0.46))));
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
  ctx.font = '26px Inter, Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText(
    'No recortes ni cambies la proporción del archivo al exportarlo desde tu tablet • Mantén la hoja en PNG',
    canvas.width / 2,
    canvas.height - 54
  );

  return canvas;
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
