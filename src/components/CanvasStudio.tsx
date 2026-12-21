import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Eraser,
  Plus,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import { GlyphStore, GlyphVariant } from '../types/handwriting';
import { DEFAULT_CHAR_GROUPS } from '../engine/defaultPool';
import {
  extractGlyphFromCanvas,
  sliceTemplateImage,
  SliceResult,
} from '../engine/glyphProcessor';
import { downloadTemplatePng, TEMPLATE_GEOMETRY } from '../engine/templateCanvas';

interface DrawCellProps {
  index: number;
  penWidth: number;
  clearSignal: number;
  onHasInkChange: (index: number, hasInk: boolean) => void;
  registerCanvas: (index: number, canvas: HTMLCanvasElement | null) => void;
}

const CELL_RES = 220;

const DrawCell: React.FC<DrawCellProps> = ({
  index,
  penWidth,
  clearSignal,
  onHasInkChange,
  registerCanvas,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<{ x: number; y: number } | null>(null);
  const hasInkRef = useRef(false);

  const resetCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasInkRef.current = false;
    onHasInkChange(index, false);
  };

  useEffect(() => {
    registerCanvas(index, canvasRef.current);
    return () => registerCanvas(index, null);
  }, [index, registerCanvas]);

  useEffect(() => {
    if (clearSignal > 0) {
      resetCanvas();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearSignal]);

  const getCoords = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * CELL_RES,
      y: ((e.clientY - rect.top) / rect.height) * CELL_RES,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drawingRef.current = true;
    const pt = getCoords(e);
    lastPtRef.current = pt;

    const ctx = canvasRef.current?.getContext('2d');
    if (ctx) {
      const pressure = e.pressure > 0 ? Math.max(0.45, Math.min(1.6, e.pressure * 1.4)) : 1;
      ctx.fillStyle = '#0F172A';
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, (penWidth * pressure) / 2, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!hasInkRef.current) {
      hasInkRef.current = true;
      onHasInkChange(index, true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPtRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!ctx) return;

    const pt = getCoords(e);
    const pressure = e.pressure > 0 ? Math.max(0.45, Math.min(1.6, e.pressure * 1.4)) : 1;
    ctx.strokeStyle = '#0F172A';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = penWidth * pressure;
    ctx.beginPath();
    ctx.moveTo(lastPtRef.current.x, lastPtRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();

    lastPtRef.current = pt;
  };

  const handlePointerUp = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  const guideBg = `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'>
      <line x1='6' y1='${TEMPLATE_GEOMETRY.ascenderRatio * 100}' x2='94' y2='${TEMPLATE_GEOMETRY.ascenderRatio * 100}' stroke='#93C5FD' stroke-width='0.8' stroke-dasharray='3,2'/>
      <line x1='6' y1='${TEMPLATE_GEOMETRY.xHeightRatio * 100}' x2='94' y2='${TEMPLATE_GEOMETRY.xHeightRatio * 100}' stroke='#93C5FD' stroke-width='0.8' stroke-dasharray='3,2'/>
      <line x1='6' y1='${TEMPLATE_GEOMETRY.baselineRatio * 100}' x2='94' y2='${TEMPLATE_GEOMETRY.baselineRatio * 100}' stroke='#38BDF8' stroke-width='1.1'/>
    </svg>`
  )}")`;

  return (
    <div className="draw-cell-card">
      <div className="draw-cell-meta">
        <span>Variante #{index + 1}</span>
        <button
          type="button"
          className="btn btn-sm"
          style={{ padding: '2px 6px', fontSize: 10 }}
          onClick={resetCanvas}
          title="Limpiar casilla"
        >
          <Eraser size={11} />
        </button>
      </div>
      <div
        className="draw-cell-box"
        style={{ backgroundImage: guideBg, backgroundSize: '100% 100%' }}
      >
        <canvas
          ref={canvasRef}
          width={CELL_RES}
          height={CELL_RES}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
      </div>
    </div>
  );
};

interface CanvasStudioProps {
  userGlyphs: GlyphStore;
  combinations: string[];
  missingChars: string[];
  initialSymbol: string | null;
  onSaveVariants: (symbol: string, variants: GlyphVariant[], mode: 'append' | 'replace') => Promise<void>;
  onBulkImport: (entries: GlyphStore) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const CanvasStudio: React.FC<CanvasStudioProps> = ({
  userGlyphs,
  combinations,
  missingChars,
  initialSymbol,
  onSaveVariants,
  onBulkImport,
  onNotify,
}) => {
  const [subMode, setSubMode] = useState<'draw' | 'template'>('draw');

  // --- Live Drawing Mode ---
  const [activeSymbol, setActiveSymbol] = useState<string>(initialSymbol || 'a');
  const [customInput, setCustomInput] = useState('');
  const [slotCount, setSlotCount] = useState(10);
  const [penWidth, setPenWidth] = useState(7);
  const [clearSignal, setClearSignal] = useState(0);
  const [filledSlots, setFilledSlots] = useState<Record<number, boolean>>({});
  const canvasRefs = useRef<Record<number, HTMLCanvasElement | null>>({});

  useEffect(() => {
    if (initialSymbol) {
      setActiveSymbol(initialSymbol);
      setSubMode('draw');
    }
  }, [initialSymbol]);

  const registerCanvas = React.useCallback(
    (index: number, canvas: HTMLCanvasElement | null) => {
      canvasRefs.current[index] = canvas;
    },
    []
  );

  const handleHasInkChange = React.useCallback((index: number, hasInk: boolean) => {
    setFilledSlots((prev) => {
      if (prev[index] === hasInk) return prev;
      return { ...prev, [index]: hasInk };
    });
  }, []);

  const handleSaveCurrentSymbol = async () => {
    const newVariants: GlyphVariant[] = [];
    for (let i = 0; i < slotCount; i++) {
      const canvas = canvasRefs.current[i];
      if (!canvas) continue;
      const v = extractGlyphFromCanvas(canvas, 220, TEMPLATE_GEOMETRY.baselineRatio, 112, 16);
      if (v) newVariants.push(v);
    }

    if (newVariants.length === 0) {
      onNotify('Dibuja al menos una variante antes de guardar.');
      return;
    }

    await onSaveVariants(activeSymbol, newVariants, 'append');
    setClearSignal((s) => s + 1);
    setFilledSlots({});
    onNotify(`Guardadas ${newVariants.length} variantes nuevas para "${activeSymbol}".`);
  };

  // --- Template a×b Mode ---
  const [tplCols, setTplCols] = useState(10);
  const [tplCharsText, setTplCharsText] = useState('a b c d e f g h i j k l m');
  const [tplTitle, setTplTitle] = useState('HandWriter-inator — Mi letra (a–m)');
  const [threshold, setThreshold] = useState(195);
  const [uploadedImg, setUploadedImg] = useState<HTMLImageElement | null>(null);
  const [slicePreview, setSlicePreview] = useState<SliceResult | null>(null);
  const tplFileRef = useRef<HTMLInputElement | null>(null);

  const parsedRowLabels = React.useMemo(() => {
    const tokens = tplCharsText
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    return tokens.length > 0 ? tokens : ['a'];
  }, [tplCharsText]);

  const tplRows = parsedRowLabels.length;

  useEffect(() => {
    if (!uploadedImg) {
      setSlicePreview(null);
      return;
    }
    const result = sliceTemplateImage(uploadedImg, {
      rows: tplRows,
      cols: tplCols,
      rowLabels: parsedRowLabels,
      threshold,
    });
    setSlicePreview(result);
  }, [uploadedImg, tplRows, tplCols, parsedRowLabels, threshold]);

  const handleUploadTemplate = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setUploadedImg(img);
      URL.revokeObjectURL(url);
    };
    img.onerror = () => {
      onNotify('No se pudo cargar la imagen. Usa un archivo PNG o JPG válido.');
      URL.revokeObjectURL(url);
    };
    img.src = url;
    e.target.value = '';
  };

  const handleConfirmTemplateImport = async () => {
    if (!slicePreview || slicePreview.detectedCells === 0) {
      onNotify('No se detectaron trazos en la plantilla. Ajusta el umbral de tinta.');
      return;
    }
    await onBulkImport(slicePreview.glyphs);
    onNotify(
      `Importadas ${slicePreview.detectedCells} variantes en ${Object.keys(slicePreview.glyphs).length} caracteres.`
    );
    setUploadedImg(null);
    setSlicePreview(null);
  };

  const applyPreset = (label: string, chars: string, cols = 10) => {
    setTplTitle(`HandWriter-inator — ${label}`);
    setTplCharsText(chars);
    setTplCols(cols);
  };

  const existingCount = userGlyphs[activeSymbol]?.length ?? 0;
  const filledCount = Object.values(filledSlots).filter(Boolean).length;

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-hero">
          <div>
            <h1>Canvas de trazos (a × b)</h1>
            <p>
              Crea tus 10 o más variantes por letra o combinación para que la escritura tenga azar natural. Puedes dibujar aquí con stylus/mouse o descargar una plantilla PNG para rellenarla en tu tablet.
            </p>
          </div>
          <div className="segmented">
            <button
              className={subMode === 'draw' ? 'active' : ''}
              onClick={() => setSubMode('draw')}
            >
              Dibujar en vivo
            </button>
            <button
              className={subMode === 'template' ? 'active' : ''}
              onClick={() => setSubMode('template')}
            >
              Plantilla a × b (PNG)
            </button>
          </div>
        </div>

        {subMode === 'draw' ? (
          <>
            {/* Missing chars quick queue */}
            {missingChars.length > 0 && (
              <div className="card" style={{ borderColor: 'rgba(217, 119, 6, 0.4)' }}>
                <div className="draw-toolbar">
                  <span style={{ fontSize: 13, fontWeight: 600, color: 'var(--warning)' }}>
                    Caracteres faltantes detectados en tu documento:
                  </span>
                  <div className="char-selector-grid">
                    {missingChars.map((ch) => (
                      <button
                        key={ch}
                        className={`char-pill missing ${activeSymbol === ch ? 'active' : ''}`}
                        onClick={() => setActiveSymbol(ch)}
                      >
                        {ch}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Symbol selector */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="draw-toolbar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <input
                    className="text-input"
                    style={{ width: 170 }}
                    placeholder="Letra o combo (ej. al)"
                    value={customInput}
                    onChange={(e) => setCustomInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && customInput.trim()) {
                        setActiveSymbol(customInput.trim());
                        setCustomInput('');
                      }
                    }}
                  />
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      if (customInput.trim()) {
                        setActiveSymbol(customInput.trim());
                        setCustomInput('');
                      }
                    }}
                  >
                    <Plus size={13} />
                    Seleccionar
                  </button>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    Casillas:
                    <input
                      type="number"
                      className="number-input"
                      style={{ width: 64, padding: '4px 8px' }}
                      min={1}
                      max={20}
                      value={slotCount}
                      onChange={(e) => setSlotCount(Math.max(1, Math.min(20, Number(e.target.value) || 10)))}
                    />
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: 'var(--text-secondary)' }}>
                    Grosor:
                    <input
                      type="range"
                      style={{ width: 84 }}
                      min={3}
                      max={16}
                      value={penWidth}
                      onChange={(e) => setPenWidth(Number(e.target.value))}
                    />
                  </label>
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {DEFAULT_CHAR_GROUPS.map((group) => (
                  <div key={group.id} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span className="section-label">{group.label}</span>
                    <div className="char-selector-grid">
                      {group.chars.map((ch) => {
                        const count = userGlyphs[ch]?.length ?? 0;
                        return (
                          <button
                            key={ch}
                            className={`char-pill ${activeSymbol === ch ? 'active' : ''} ${count >= 10 ? 'done' : ''}`}
                            onClick={() => setActiveSymbol(ch)}
                            title={`${ch}: ${count} variantes propias`}
                          >
                            <span>{ch}</span>
                            {count > 0 && (
                              <span style={{ fontSize: 10, color: count >= 10 ? 'var(--success)' : 'var(--text-muted)' }}>
                                {count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}

                {combinations.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                    <span className="section-label">Combinaciones personalizadas</span>
                    <div className="char-selector-grid">
                      {combinations.map((combo) => {
                        const count = userGlyphs[combo]?.length ?? 0;
                        return (
                          <button
                            key={combo}
                            className={`char-pill ${activeSymbol === combo ? 'active' : ''} ${count >= 10 ? 'done' : ''}`}
                            onClick={() => setActiveSymbol(combo)}
                          >
                            <span>{combo}</span>
                            {count > 0 && (
                              <span style={{ fontSize: 10, color: count >= 10 ? 'var(--success)' : 'var(--text-muted)' }}>
                                {count}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Drawing area */}
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="draw-toolbar">
                <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                  <span style={{ fontFamily: '"JetBrains Mono", monospace', fontSize: 28, fontWeight: 700, padding: '2px 14px', borderRadius: 10, background: 'var(--bg-panel-alt)', border: '1px solid var(--border)' }}>
                    {activeSymbol}
                  </span>
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    <span style={{ fontWeight: 600 }}>
                      {existingCount} {existingCount === 1 ? 'variante guardada' : 'variantes guardadas'}
                    </span>
                    <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                      {existingCount >= 10
                        ? 'Excelente: ya tienes 10+ opciones para este carácter.'
                        : `Recomendado: al menos 10 variantes (te faltan ${Math.max(0, 10 - existingCount)}).`}
                    </span>
                  </div>
                </div>

                <div className="toolbar-group">
                  <button
                    className="btn btn-sm"
                    onClick={() => {
                      setClearSignal((s) => s + 1);
                      setFilledSlots({});
                    }}
                  >
                    <Trash2 size={13} />
                    Limpiar todo
                  </button>
                  <button className="btn btn-primary" onClick={handleSaveCurrentSymbol}>
                    <Save size={14} />
                    Guardar ({filledCount}/{slotCount})
                  </button>
                </div>
              </div>

              <div className="draw-cells-grid">
                {Array.from({ length: slotCount }, (_, i) => (
                  <DrawCell
                    key={`${activeSymbol}-${i}`}
                    index={i}
                    penWidth={penWidth}
                    clearSignal={clearSignal}
                    onHasInkChange={handleHasInkChange}
                    registerCanvas={registerCanvas}
                  />
                ))}
              </div>
            </div>
          </>
        ) : (
          /* Template a×b mode */
          <>
            <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
              <div className="callout">
                <strong>¿Prefieres rellenar en tu tablet (GoodNotes, Notability, Samsung Notes, etc.)?</strong>{' '}
                Configura la cuadrícula <code>{tplRows} × {tplCols}</code>, descarga el PNG en alta resolución (A4 300 DPI), escribe en tinta negra/azul sobre las líneas cian, exporta de vuelta como PNG sin recortar y súbelo aquí. También hay plantillas listas en la carpeta <code>templates/</code> del repositorio.
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="section-label" style={{ alignSelf: 'center', marginRight: 6 }}>
                  Presets rápidos:
                </span>
                <button className="btn btn-sm" onClick={() => applyPreset('Minúsculas a–m', 'a b c d e f g h i j k l m', 10)}>
                  a–m (13×10)
                </button>
                <button className="btn btn-sm" onClick={() => applyPreset('Minúsculas n–z + ñ', 'n ñ o p q r s t u v w x y z', 10)}>
                  n–z + ñ (14×10)
                </button>
                <button className="btn btn-sm" onClick={() => applyPreset('Mayúsculas A–M', 'A B C D E F G H I J K L M', 10)}>
                  A–M (13×10)
                </button>
                <button className="btn btn-sm" onClick={() => applyPreset('Mayúsculas N–Z + Ñ', 'N Ñ O P Q R S T U V W X Y Z', 10)}>
                  N–Z + Ñ (14×10)
                </button>
                <button className="btn btn-sm" onClick={() => applyPreset('Combinaciones', combinations.join(' '), 10)}>
                  Combinaciones ({combinations.length}×10)
                </button>
                {missingChars.length > 0 && (
                  <button className="btn btn-warning btn-sm" onClick={() => applyPreset('Faltantes', missingChars.join(' '), 10)}>
                    Faltantes ({missingChars.length}×10)
                  </button>
                )}
              </div>

              <div className="form-grid">
                <label className="field">
                  <span>Título de la hoja</span>
                  <input
                    className="text-input"
                    value={tplTitle}
                    onChange={(e) => setTplTitle(e.target.value)}
                  />
                </label>
                <label className="field">
                  <span>Columnas / variantes (b)</span>
                  <input
                    type="number"
                    className="number-input"
                    min={1}
                    max={15}
                    value={tplCols}
                    onChange={(e) => setTplCols(Math.max(1, Math.min(15, Number(e.target.value) || 10)))}
                  />
                </label>
                <label className="field" style={{ gridColumn: 'span 2' }}>
                  <span>Filas / caracteres separados por espacio ({tplRows} filas)</span>
                  <input
                    className="text-input"
                    style={{ fontFamily: '"JetBrains Mono", monospace' }}
                    value={tplCharsText}
                    onChange={(e) => setTplCharsText(e.target.value)}
                  />
                </label>
              </div>

              <div className="toolbar-group" style={{ flexWrap: 'wrap' }}>
                <button
                  className="btn btn-primary"
                  onClick={() =>
                    downloadTemplatePng(
                      { rows: tplRows, cols: tplCols, rowLabels: parsedRowLabels, title: tplTitle },
                      `plantilla_${tplRows}x${tplCols}.png`
                    )
                  }
                >
                  <Download size={14} />
                  Descargar plantilla PNG ({tplRows}×{tplCols})
                </button>

                <input
                  ref={tplFileRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  style={{ display: 'none' }}
                  onChange={handleUploadTemplate}
                />
                <button
                  className="btn"
                  onClick={() => tplFileRef.current?.click()}
                >
                  <Upload size={14} />
                  Subir plantilla rellena
                </button>
              </div>
            </div>

            {slicePreview && (
              <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
                <div className="draw-toolbar">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                    <CheckCircle2 size={18} color="var(--success)" />
                    <span style={{ fontWeight: 600 }}>
                      Detectadas {slicePreview.detectedCells} de {slicePreview.totalCells} casillas
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                      Umbral tinta ({threshold}):
                      <input
                        type="range"
                        style={{ width: 120 }}
                        min={110}
                        max={240}
                        value={threshold}
                        onChange={(e) => setThreshold(Number(e.target.value))}
                      />
                    </label>
                    <button className="btn btn-primary" onClick={handleConfirmTemplateImport}>
                      Importar al paquete
                    </button>
                  </div>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {slicePreview.previewRows.map((row) => (
                    <div
                      key={row.label}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 12,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: 'var(--bg-input)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      <span style={{ fontFamily: '"JetBrains Mono", monospace', fontWeight: 700, minWidth: 38, textAlign: 'center' }}>
                        {row.label}
                      </span>
                      <div className="variant-strip" style={{ flex: 1 }}>
                        {row.variants.length === 0 ? (
                          <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>Sin trazos detectados</span>
                        ) : (
                          row.variants.map((v) => (
                            <div key={v.id} className="variant-thumb">
                              <img src={v.dataUrl} alt={row.label} />
                            </div>
                          ))
                        )}
                      </div>
                      <span className={`count-badge ${row.variants.length > 0 ? 'ok' : 'low'}`}>
                        {row.variants.length}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
};
