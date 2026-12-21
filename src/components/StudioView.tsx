import React, { useEffect, useRef, useState } from 'react';
import {
  FileUp,
  SlidersHorizontal,
  ZoomIn,
  ZoomOut,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import {
  GlyphStore,
  RenderSettings,
  SAMPLE_TEXT,
  TokenizeResult,
} from '../types/handwriting';
import { RenderedPage, renderPageToCanvas } from '../engine/pageRenderer';
import { importTextFile } from '../engine/fileImporter';
import { fitSettingsToPageCount } from '../engine/pageFitter';
import { MissingCharsBanner } from './MissingCharsBanner';
import { SettingsPanel } from './SettingsPanel';

interface PageCanvasProps {
  page: RenderedPage;
  settings: RenderSettings;
  zoom: number;
  imageVersion: number;
}

const PageCanvas: React.FC<PageCanvasProps> = ({
  page,
  settings,
  zoom,
  imageVersion,
}) => {
  const ref = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    renderPageToCanvas(canvas, page, settings, zoom * dpr);
  }, [page, settings, zoom, imageVersion]);

  return (
    <div
      className="page-frame"
      style={{
        width: Math.round(page.width * zoom),
        height: Math.round(page.height * zoom),
      }}
    >
      <canvas
        ref={ref}
        style={{
          width: Math.round(page.width * zoom),
          height: Math.round(page.height * zoom),
        }}
      />
      <span className="page-number-tag">Página {page.pageIndex + 1}</span>
    </div>
  );
};

interface StudioViewProps {
  text: string;
  onChangeText: (text: string) => void;
  settings: RenderSettings;
  onChangeSettings: (patch: Partial<RenderSettings>) => void;
  userGlyphs: GlyphStore;
  defaultPool: GlyphStore;
  combinations: string[];
  tokenizeResult: TokenizeResult;
  pages: RenderedPage[];
  imageVersion: number;
  onDrawMissing: (chars: string[]) => void;
  onNotify: (msg: string) => void;
}

export const StudioView: React.FC<StudioViewProps> = ({
  text,
  onChangeText,
  settings,
  onChangeSettings,
  userGlyphs,
  defaultPool,
  combinations,
  tokenizeResult,
  pages,
  imageVersion,
  onDrawMissing,
  onNotify,
}) => {
  const [zoom, setZoom] = useState(0.76);
  const [showSettings, setShowSettings] = useState(true);
  const [isImporting, setIsImporting] = useState(false);
  const [autoFitOnImport, setAutoFitOnImport] = useState(true);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsImporting(true);
    try {
      const doc = await importTextFile(file, true);
      onChangeText(doc.text);

      if (autoFitOnImport && doc.pages > 0) {
        const fit = fitSettingsToPageCount(
          doc.text,
          userGlyphs,
          defaultPool,
          combinations,
          settings,
          doc.pages
        );
        onChangeSettings(fit.patch);
        const estTag = doc.pagesEstimated ? ' estimadas' : '';
        onNotify(
          `Importado "${doc.fileName}" (${doc.pages} págs.${estTag}) → ajustado a ${fit.achievedPages} ${fit.achievedPages === 1 ? 'página' : 'páginas'} (tamaño ${fit.patch.fontSize ?? settings.fontSize}px).`
        );
      } else {
        onNotify(
          `Importado "${doc.fileName}" (${doc.pages} ${doc.pages === 1 ? 'pág.' : 'págs.'}${doc.pagesEstimated ? ' est.' : ''}).`
        );
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'No se pudo leer el archivo.';
      onNotify(`Error al importar: ${message}`);
    } finally {
      setIsImporting(false);
      e.target.value = '';
    }
  };

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;
  const { stats } = tokenizeResult;

  return (
    <div className={`studio-layout ${showSettings ? '' : 'settings-collapsed'}`}>
      {/* Left Pane: Text editor & file import */}
      <section className="pane" aria-label="Editor de texto">
        <div className="pane-toolbar">
          <span className="pane-title">Texto de entrada</span>
          <div className="toolbar-group">
            <input
              ref={fileInputRef}
              type="file"
              accept=".txt,.md,.markdown,.docx,.pdf"
              style={{ display: 'none' }}
              onChange={handleFileChange}
            />
            <button
              className="btn btn-sm"
              onClick={() => fileInputRef.current?.click()}
              disabled={isImporting}
              title="Cargar archivo .txt, .md, .docx o .pdf"
            >
              <FileUp size={13} />
              {isImporting ? 'Leyendo…' : 'Cargar archivo'}
            </button>
            <button
              className="btn btn-sm"
              onClick={() => onChangeText(SAMPLE_TEXT)}
              title="Cargar texto de ejemplo"
            >
              <RotateCcw size={13} />
            </button>
            <button
              className="btn btn-sm"
              onClick={() => onChangeText('')}
              title="Limpiar texto"
            >
              <Trash2 size={13} />
            </button>
          </div>
        </div>

        <MissingCharsBanner
          missingChars={tokenizeResult.missingChars}
          useDefaultPool={settings.useDefaultPool}
          onDrawMissing={onDrawMissing}
          onEnableDefaultPool={() => onChangeSettings({ useDefaultPool: true })}
        />

        <textarea
          className="editor-textarea"
          value={text}
          onChange={(e) => onChangeText(e.target.value)}
          placeholder="Escribe aquí o sube un archivo (.txt, .md, .docx, .pdf) para transcribirlo en tiempo real…"
          spellCheck={false}
        />

        <div className="editor-footer">
          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <span>
              {wordCount} palabras · {text.length} caracteres · {pages.length}{' '}
              {pages.length === 1 ? 'página' : 'páginas'}
            </span>
            <label
              className="toggle-row"
              style={{ gap: 6, fontSize: 11.5 }}
              title="Al cargar un archivo, ajusta tamaño de letra e interlineado automáticamente para igualar su número de páginas."
            >
              <input
                type="checkbox"
                style={{ width: 13, height: 13 }}
                checked={autoFitOnImport}
                onChange={(e) => setAutoFitOnImport(e.target.checked)}
              />
              <span>Auto-ajustar páginas al importar</span>
            </label>
          </div>
          <span>
            Ligaduras: {stats.combinationsApplied}/{stats.combinationOpportunities} · Propios:{' '}
            {stats.userGlyphs}/{stats.totalGlyphs}
          </span>
        </div>
      </section>

      {/* Center Pane: Live tablet preview */}
      <section className="pane" aria-label="Vista previa manuscrita">
        <div className="pane-toolbar">
          <span className="pane-title">
            Vista previa en vivo ({pages.length} {pages.length === 1 ? 'pág.' : 'págs.'})
          </span>
          <div className="toolbar-group">
            <button
              className="btn btn-sm"
              onClick={() => setZoom((z) => Math.max(0.4, Number((z - 0.1).toFixed(2))))}
              title="Reducir zoom"
            >
              <ZoomOut size={13} />
            </button>
            <span style={{ fontSize: 12, minWidth: 42, textAlign: 'center', fontFamily: '"JetBrains Mono", monospace' }}>
              {Math.round(zoom * 100)}%
            </span>
            <button
              className="btn btn-sm"
              onClick={() => setZoom((z) => Math.min(1.5, Number((z + 0.1).toFixed(2))))}
              title="Aumentar zoom"
            >
              <ZoomIn size={13} />
            </button>
            {!showSettings && (
              <button
                className="btn btn-sm"
                onClick={() => setShowSettings(true)}
                title="Mostrar parámetros de aleatoriedad"
              >
                <SlidersHorizontal size={13} />
                Parámetros
              </button>
            )}
          </div>
        </div>

        <div className="preview-desk">
          {pages.map((page) => (
            <PageCanvas
              key={page.pageIndex}
              page={page}
              settings={settings}
              zoom={zoom}
              imageVersion={imageVersion}
            />
          ))}
        </div>
      </section>

      {/* Right Pane: Parameters */}
      {showSettings && (
        <SettingsPanel
          settings={settings}
          onChange={onChangeSettings}
          onClose={() => setShowSettings(false)}
        />
      )}
    </div>
  );
};
