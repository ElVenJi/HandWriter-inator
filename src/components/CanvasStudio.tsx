import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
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
  isPdfFile,
  LoadedPdfTemplate,
  loadPdfTemplatePages,
  sliceLoadedPdfTemplateAsync,
  sliceTemplateImage,
  SliceResult,
} from '../engine/glyphProcessor';
import {
  downloadTemplatePdf,
  downloadTemplatePng,
  TEMPLATE_GEOMETRY,
  TEMPLATE_PRESETS,
} from '../engine/templateCanvas';

interface DrawCellProps {
  index: number;
  penWidth: number;
  clearSignal: number;
  onHasInkChange: (index: number, hasInk: boolean) => void;
  registerCanvas: (index: number, canvas: HTMLCanvasElement | null) => void;
}

const CELL_RES = 320;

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
  pendingTemplateFile?: File | null;
  onConsumePendingTemplateFile?: () => void;
  onSaveVariants: (symbol: string, variants: GlyphVariant[], mode: 'append' | 'replace') => Promise<void>;
  onBulkImport: (entries: GlyphStore) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const CanvasStudio: React.FC<CanvasStudioProps> = ({
  userGlyphs,
  combinations,
  missingChars,
  initialSymbol,
  pendingTemplateFile = null,
  onConsumePendingTemplateFile,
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
      const v = extractGlyphFromCanvas(canvas, 220, TEMPLATE_GEOMETRY.baselineRatio, 240, 16);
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
  const [thresholdDraft, setThresholdDraft] = useState(195);
  const [threshold, setThreshold] = useState(195);
  const [uploadedImg, setUploadedImg] = useState<HTMLImageElement | null>(null);
  const [uploadedPdf, setUploadedPdf] = useState<LoadedPdfTemplate | null>(null);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [isImportingPack, setIsImportingPack] = useState(false);
  const [processingState, setProcessingState] = useState<{
    label: string;
    current: number;
    total: number;
    indeterminate?: boolean;
  } | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [pdfMetaSummary, setPdfMetaSummary] = useState<{
    fileName: string;
    numPages: number;
    usedManifest: boolean;
    colsSource: 'manifest' | 'optical' | 'filename' | null;
    resolvedCols: number;
    pageSummaries: string[];
  } | null>(null);
  const [slicePreview, setSlicePreview] = useState<SliceResult | null>(null);
  const tplFileRef = useRef<HTMLInputElement | null>(null);

  // Debounce sensitivity slider so dragging never freezes the UI
  useEffect(() => {
    const id = window.setTimeout(() => setThreshold(thresholdDraft), 350);
    return () => window.clearTimeout(id);
  }, [thresholdDraft]);

  const parsedRowLabels = React.useMemo(() => {
    const tokens = tplCharsText
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean);
    return tokens.length > 0 ? tokens : ['a'];
  }, [tplCharsText]);

  const tplRows = parsedRowLabels.length;

  useEffect(() => {
    let cancelled = false;

    if (uploadedPdf) {
      setProcessingState({
        label: `Analizando páginas del PDF (0/${uploadedPdf.numPages})…`,
        current: 0,
        total: uploadedPdf.numPages,
      });

      void sliceLoadedPdfTemplateAsync(
        uploadedPdf,
        {
          cols: tplCols,
          rowLabels: parsedRowLabels,
          combinations,
          threshold,
        },
        (current, total, pageTitle) => {
          if (cancelled) return;
          setProcessingState({
            label: `Recortando caracteres — pág. ${current}/${total} (${pageTitle})…`,
            current,
            total,
          });
        },
        () => cancelled
      ).then((result) => {
        if (cancelled || !result) return;
        setSlicePreview(result);
        setPdfMetaSummary({
          fileName: uploadedPdf.fileName,
          numPages: uploadedPdf.numPages,
          usedManifest: result.usedManifest,
          colsSource: uploadedPdf.detectedColsSource,
          resolvedCols: result.resolvedCols,
          pageSummaries: result.pageSummaries,
        });
        setProcessingState(null);
      });

      return () => {
        cancelled = true;
      };
    }

    setPdfMetaSummary(null);

    if (!uploadedImg) {
      setSlicePreview(null);
      setProcessingState(null);
      return;
    }

    setProcessingState({
      label: 'Recortando casillas de la imagen…',
      current: 0,
      total: 1,
      indeterminate: true,
    });
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const result = sliceTemplateImage(uploadedImg, {
        rows: tplRows,
        cols: tplCols,
        rowLabels: parsedRowLabels,
        threshold,
      });
      if (!cancelled) {
        setSlicePreview(result);
        setProcessingState(null);
      }
    }, 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [uploadedImg, uploadedPdf, tplRows, tplCols, parsedRowLabels, combinations, threshold]);

  const processTemplateFile = React.useCallback(
    async (file: File) => {
      setUploadError(null);
      const isPdf = await isPdfFile(file);
      if (isPdf) {
        setIsLoadingPdf(true);
        setUploadedImg(null);
        setSlicePreview(null);
        setProcessingState({
          label: `Leyendo PDF "${file.name}"…`,
          current: 0,
          total: 1,
          indeterminate: true,
        });
        try {
          const loaded = await loadPdfTemplatePages(file, 2600, (cur, total) => {
            setProcessingState({
              label: `Renderizando PDF — página ${cur} de ${total}…`,
              current: cur,
              total,
            });
          });
          if (loaded.detectedCols !== null) {
            setTplCols(loaded.detectedCols);
          }
          setUploadedPdf(loaded);
          const colsNote =
            loaded.detectedCols !== null
              ? `, ${loaded.detectedCols} columnas detectadas`
              : '';
          onNotify(
            `PDF "${file.name}" cargado (${loaded.numPages} ${loaded.numPages === 1 ? 'pág.' : 'págs.'}${colsNote}).`
          );
        } catch (err) {
          setUploadedPdf(null);
          setProcessingState(null);
          const msg =
            err instanceof Error
              ? `No se pudo leer el PDF "${file.name}": ${err.message}`
              : `No se pudo leer el PDF "${file.name}".`;
          setUploadError(msg);
          onNotify(msg);
        } finally {
          setIsLoadingPdf(false);
        }
        return;
      }

      setUploadedPdf(null);
      setProcessingState({
        label: `Cargando imagen "${file.name}"…`,
        current: 0,
        total: 1,
        indeterminate: true,
      });
      const url = URL.createObjectURL(file);
      const img = new Image();
      img.onload = () => {
        setUploadedImg(img);
        URL.revokeObjectURL(url);
      };
      img.onerror = () => {
        setProcessingState(null);
        const msg = `No se pudo cargar "${file.name}". Usa un archivo PDF, PNG, JPG o WEBP válido.`;
        setUploadError(msg);
        onNotify(msg);
        URL.revokeObjectURL(url);
      };
      img.src = url;
    },
    [onNotify]
  );

  useEffect(() => {
    if (!pendingTemplateFile) return;
    setSubMode('template');
    void processTemplateFile(pendingTemplateFile);
    onConsumePendingTemplateFile?.();
  }, [pendingTemplateFile, onConsumePendingTemplateFile, processTemplateFile]);

  const handleUploadTemplate = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    await processTemplateFile(file);
  };

  const handleConfirmTemplateImport = async () => {
    if (!slicePreview || slicePreview.detectedCells === 0) {
      onNotify('No se detectaron trazos en la plantilla. Sube la sensibilidad de tinta.');
      return;
    }
    setIsImportingPack(true);
    setProcessingState({
      label: `Guardando ${slicePreview.detectedCells} variantes en tu paquete…`,
      current: 0,
      total: 1,
      indeterminate: true,
    });
    // Yield briefly so the spinner & progress bar render immediately before IndexedDB work
    await new Promise((r) => window.setTimeout(r, 30));
    try {
      await onBulkImport(slicePreview.glyphs);
      onNotify(
        `Importadas ${slicePreview.detectedCells} variantes en ${Object.keys(slicePreview.glyphs).length} caracteres.`
      );
      setUploadedImg(null);
      setUploadedPdf(null);
      setPdfMetaSummary(null);
      setSlicePreview(null);
    } catch (err) {
      const msg =
        err instanceof Error ? `Error al guardar en el paquete: ${err.message}` : 'Error al guardar en el paquete.';
      setUploadError(msg);
      onNotify(msg);
    } finally {
      setIsImportingPack(false);
      setProcessingState(null);
    }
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
              Plantilla a × b (PNG / PDF)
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
                <strong>¿Prefieres rellenar en tu tablet (Samsung Notes, GoodNotes, Notability, etc.)?</strong>{' '}
                Configura la cuadrícula <code>{tplRows} × {tplCols}</code>, descarga el <strong>PDF</strong> (recomendado para tablets) o el PNG en alta resolución (A4 300 DPI), escribe en tinta negra/azul sobre las líneas cian, exporta manteniendo la proporción original y súbelo aquí. También puedes bajar todas las hojas juntas en <strong>Paquete → Descargar todas las plantillas (.zip)</strong>.
              </div>

              <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <span className="section-label" style={{ alignSelf: 'center', marginRight: 6 }}>
                  Presets rápidos:
                </span>
                {TEMPLATE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    className="btn btn-sm"
                    onClick={() =>
                      applyPreset(preset.title, preset.chars.join(' '), tplCols)
                    }
                  >
                    {preset.buttonLabel} ({preset.chars.length}×{tplCols})
                  </button>
                ))}
                <button
                  className="btn btn-sm"
                  onClick={() =>
                    applyPreset('Combinaciones', combinations.join(' '), tplCols)
                  }
                >
                  Combinaciones ({combinations.length}×{tplCols})
                </button>
                {missingChars.length > 0 && (
                  <button
                    className="btn btn-warning btn-sm"
                    onClick={() =>
                      applyPreset('Faltantes', missingChars.join(' '), tplCols)
                    }
                  >
                    Faltantes ({missingChars.length}×{tplCols})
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
                    max={20}
                    value={tplCols}
                    onChange={(e) => setTplCols(Math.max(1, Math.min(20, Number(e.target.value) || 10)))}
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
                    downloadTemplatePdf(
                      { rows: tplRows, cols: tplCols, rowLabels: parsedRowLabels, title: tplTitle },
                      `plantilla_${tplRows}x${tplCols}.pdf`
                    )
                  }
                >
                  <Download size={14} />
                  Descargar plantilla PDF ({tplRows}×{tplCols})
                </button>

                <button
                  className="btn"
                  onClick={() =>
                    downloadTemplatePng(
                      { rows: tplRows, cols: tplCols, rowLabels: parsedRowLabels, title: tplTitle },
                      `plantilla_${tplRows}x${tplCols}.png`
                    )
                  }
                >
                  <Download size={14} />
                  Descargar PNG ({tplRows}×{tplCols})
                </button>

                <input
                  ref={tplFileRef}
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/*"
                  style={{ display: 'none' }}
                  onChange={handleUploadTemplate}
                />
                <button
                  className="btn"
                  disabled={isLoadingPdf || isImportingPack}
                  onClick={() => tplFileRef.current?.click()}
                >
                  {isLoadingPdf ? <span className="spinner" aria-hidden="true" /> : <Upload size={14} />}
                  {isLoadingPdf ? 'Procesando PDF…' : 'Subir plantilla (PNG / PDF)'}
                </button>
              </div>

              {processingState && (
                <div className="loading-card" role="status" aria-live="polite">
                  <div className="loading-header">
                    <span className="spinner spinner-lg" aria-hidden="true" />
                    <span>{processingState.label}</span>
                  </div>
                  <div className="progress-bar">
                    <div
                      className={`progress-bar-fill ${processingState.indeterminate ? 'indeterminate' : ''}`}
                      style={
                        processingState.indeterminate
                          ? undefined
                          : {
                              width: `${Math.min(
                                100,
                                Math.round(
                                  (processingState.current / Math.max(1, processingState.total)) * 100
                                )
                              )}%`,
                            }
                      }
                    />
                  </div>
                </div>
              )}

              {uploadError && (
                <div
                  role="alert"
                  style={{
                    display: 'flex',
                    alignItems: 'flex-start',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: 'var(--danger-soft)',
                    border: '1px solid rgba(185, 28, 28, 0.3)',
                    color: 'var(--danger)',
                    fontSize: 12.5,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'flex-start', gap: 8 }}>
                    <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} />
                    <span>{uploadError}</span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => setUploadError(null)}
                    style={{ padding: '2px 8px', fontSize: 11 }}
                  >
                    Cerrar
                  </button>
                </div>
              )}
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
                  {pdfMetaSummary && (
                    <div
                      className="callout"
                      style={{
                        width: '100%',
                        order: 3,
                        fontSize: 12.5,
                        padding: '10px 12px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 6,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
                        <span>
                          <strong>
                            PDF de {pdfMetaSummary.numPages}{' '}
                            {pdfMetaSummary.numPages === 1 ? 'página' : 'páginas'} procesado
                          </strong>{' '}
                          ({pdfMetaSummary.fileName}) —{' '}
                          {pdfMetaSummary.usedManifest
                            ? `metadatos intactos (${pdfMetaSummary.resolvedCols} columnas).`
                            : pdfMetaSummary.colsSource === 'optical'
                            ? `${pdfMetaSummary.resolvedCols} columnas detectadas automáticamente desde la cuadrícula.`
                            : pdfMetaSummary.colsSource === 'filename'
                            ? `${pdfMetaSummary.resolvedCols} columnas detectadas desde el nombre del archivo.`
                            : `asignado por orden estándar con ${tplCols} columnas.`}
                        </span>

                        {!pdfMetaSummary.usedManifest && (
                          <label style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 12 }}>
                            Columnas:
                            <input
                              type="number"
                              className="number-input"
                              style={{ width: 62, padding: '3px 7px' }}
                              min={1}
                              max={20}
                              value={tplCols}
                              onChange={(e) =>
                                setTplCols(Math.max(1, Math.min(20, Number(e.target.value) || 10)))
                              }
                            />
                          </label>
                        )}
                      </div>
                      {pdfMetaSummary.pageSummaries.length > 1 && (
                        <div
                          style={{
                            fontSize: 11.5,
                            color: 'var(--text-secondary)',
                            fontFamily: '"JetBrains Mono", monospace',
                          }}
                        >
                          {pdfMetaSummary.pageSummaries.join(' · ')}
                        </div>
                      )}
                    </div>
                  )}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12.5 }}>
                        <span>Sensibilidad de tinta ({thresholdDraft}):</span>
                        <input
                          type="range"
                          style={{ width: 130 }}
                          min={110}
                          max={240}
                          value={thresholdDraft}
                          onChange={(e) => setThresholdDraft(Number(e.target.value))}
                        />
                      </label>
                      <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                        Más alto capta trazos suaves · Más bajo limpia manchas del fondo
                      </span>
                    </div>
                    <button
                      className="btn btn-primary"
                      disabled={isImportingPack || Boolean(processingState)}
                      onClick={() => void handleConfirmTemplateImport()}
                    >
                      {isImportingPack && <span className="spinner" aria-hidden="true" />}
                      {isImportingPack
                        ? 'Guardando en paquete…'
                        : 'Importar al paquete'}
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
