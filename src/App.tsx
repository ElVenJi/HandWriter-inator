import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AppView,
  DEFAULT_COMBINATIONS,
  GlyphStore,
  GlyphVariant,
  RenderSettings,
  SAMPLE_TEXT,
  ThemeMode,
} from './types/handwriting';
import {
  clearGlyphStore,
  loadCombinations,
  loadGlyphStore,
  loadSettings,
  loadTheme,
  saveCombinations,
  saveGlyphKey,
  saveGlyphStoreBulk,
  saveSettings,
  saveTheme,
} from './storage/glyphDb';
import { getDefaultPool } from './engine/defaultPool';
import { tokenizeText } from './engine/tokenizer';
import {
  clearTintedCache,
  layoutPages,
  preloadTokenImages,
} from './engine/pageRenderer';
import { exportPagesToPdf } from './engine/pdfExporter';
import { Header } from './components/Header';
import { StudioView } from './components/StudioView';
import { CanvasStudio } from './components/CanvasStudio';
import { CombinationsView } from './components/CombinationsView';
import { PackManagerView } from './components/PackManagerView';

const App: React.FC = () => {
  const [activeView, setActiveView] = useState<AppView>('studio');
  const [theme, setTheme] = useState<ThemeMode>(() => loadTheme());
  const [settings, setSettings] = useState<RenderSettings>(() => loadSettings());
  const [text, setText] = useState<string>(SAMPLE_TEXT);
  const [debouncedText, setDebouncedText] = useState<string>(SAMPLE_TEXT);
  const [userGlyphs, setUserGlyphs] = useState<GlyphStore>({});
  const [combinations, setCombinations] = useState<string[]>(DEFAULT_COMBINATIONS);
  const [canvasInitialSymbol, setCanvasInitialSymbol] = useState<string | null>(null);
  const [pendingTemplateFile, setPendingTemplateFile] = useState<File | null>(null);
  const [imageVersion, setImageVersion] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const defaultPool = useMemo(() => getDefaultPool(settings.strokeWeight), [settings.strokeWeight]);

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3200);
  }, []);

  // Load persisted glyphs and combinations
  useEffect(() => {
    void (async () => {
      const [loadedGlyphs, loadedCombos] = await Promise.all([
        loadGlyphStore(),
        loadCombinations(),
      ]);
      setUserGlyphs(loadedGlyphs);
      setCombinations(loadedCombos);
    })();
  }, []);

  // Apply theme
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    saveTheme(theme);
  }, [theme]);

  // Persist settings
  useEffect(() => {
    saveSettings(settings);
  }, [settings]);

  // Light debounce for smooth real-time typing (Overleaf feel)
  useEffect(() => {
    const id = window.setTimeout(() => setDebouncedText(text), 75);
    return () => window.clearTimeout(id);
  }, [text]);

  const handleChangeSettings = useCallback((patch: Partial<RenderSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
  }, []);

  const tokenizeResult = useMemo(
    () => tokenizeText(debouncedText, userGlyphs, defaultPool, combinations, settings),
    [debouncedText, userGlyphs, defaultPool, combinations, settings]
  );

  const pages = useMemo(
    () => layoutPages(tokenizeResult.tokens, settings),
    [tokenizeResult.tokens, settings]
  );

  // Preload variant images so canvas renders crisply without flicker
  useEffect(() => {
    let active = true;
    void preloadTokenImages(tokenizeResult.tokens).then(() => {
      if (active) setImageVersion((v) => v + 1);
    });
    return () => {
      active = false;
    };
  }, [tokenizeResult.tokens]);

  const handleSaveVariants = useCallback(
    async (symbol: string, variants: GlyphVariant[], mode: 'append' | 'replace') => {
      const nextList =
        mode === 'replace' ? variants : [...(userGlyphs[symbol] ?? []), ...variants];
      const nextStore = { ...userGlyphs, [symbol]: nextList };
      setUserGlyphs(nextStore);
      await saveGlyphKey(symbol, nextList);
      clearTintedCache();
      setImageVersion((v) => v + 1);
    },
    [userGlyphs]
  );

  const handleBulkImport = useCallback(
    async (entries: GlyphStore) => {
      const merged: GlyphStore = { ...userGlyphs };
      for (const [k, list] of Object.entries(entries)) {
        merged[k] = [...(merged[k] ?? []), ...list];
      }
      setUserGlyphs(merged);
      await saveGlyphStoreBulk(merged);
      clearTintedCache();
      setImageVersion((v) => v + 1);
    },
    [userGlyphs]
  );

  const handleDeleteSymbol = useCallback(
    async (symbol: string) => {
      const next = { ...userGlyphs };
      delete next[symbol];
      setUserGlyphs(next);
      await saveGlyphKey(symbol, []);
      clearTintedCache();
      notify(`Eliminadas las variantes propias de "${symbol}".`);
    },
    [userGlyphs, notify]
  );

  const handleClearAll = useCallback(async () => {
    setUserGlyphs({});
    await clearGlyphStore();
    clearTintedCache();
    notify('Se eliminaron todos tus glifos propios.');
  }, [notify]);

  const handleAddCombination = useCallback(
    async (combo: string) => {
      const next = [...combinations, combo];
      setCombinations(next);
      await saveCombinations(next);
    },
    [combinations]
  );

  const handleRemoveCombination = useCallback(
    async (combo: string) => {
      const next = combinations.filter((c) => c !== combo);
      setCombinations(next);
      await saveCombinations(next);
      notify(`Combinación "${combo}" eliminada.`);
    },
    [combinations, notify]
  );

  const handleImportPack = useCallback(
    async (glyphs: GlyphStore, importedCombos: string[]) => {
      const mergedGlyphs: GlyphStore = { ...userGlyphs };
      for (const [k, list] of Object.entries(glyphs)) {
        mergedGlyphs[k] = [...(mergedGlyphs[k] ?? []), ...list];
      }
      setUserGlyphs(mergedGlyphs);
      await saveGlyphStoreBulk(mergedGlyphs);

      if (importedCombos.length > 0) {
        const mergedCombos = Array.from(new Set([...combinations, ...importedCombos]));
        setCombinations(mergedCombos);
        await saveCombinations(mergedCombos);
      }
      clearTintedCache();
      setImageVersion((v) => v + 1);
    },
    [userGlyphs, combinations]
  );

  const handleDrawSymbol = useCallback((symbol: string) => {
    setCanvasInitialSymbol(symbol);
    setActiveView('canvas');
  }, []);

  const handleUploadTemplateFromPack = useCallback((file: File) => {
    setPendingTemplateFile(file);
    setActiveView('canvas');
  }, []);

  const handleConsumePendingTemplateFile = useCallback(() => {
    setPendingTemplateFile(null);
  }, []);

  const handleDrawMissing = useCallback((chars: string[]) => {
    if (chars.length > 0) {
      setCanvasInitialSymbol(chars[0]);
    }
    setActiveView('canvas');
  }, []);

  const handleRerollSeed = useCallback(() => {
    const newSeed = Math.floor(1000 + Math.random() * 89999);
    setSettings((prev) => ({ ...prev, seed: newSeed }));
    notify(`Nueva semilla aleatoria: #${newSeed}`);
  }, [notify]);

  const handleExportPdf = useCallback(async () => {
    setIsExporting(true);
    try {
      await preloadTokenImages(tokenizeResult.tokens);
      await exportPagesToPdf(pages, settings, 'HandWriter-inator.pdf', 2);
      notify(`PDF exportado (${pages.length} ${pages.length === 1 ? 'página' : 'páginas'}).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Error al exportar PDF.');
    } finally {
      setIsExporting(false);
    }
  }, [pages, settings, tokenizeResult.tokens, notify]);

  return (
    <div className="app-shell">
      <Header
        activeView={activeView}
        onSelectView={setActiveView}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        missingCount={tokenizeResult.missingChars.length}
        onRerollSeed={handleRerollSeed}
        onExportPdf={handleExportPdf}
        isExporting={isExporting}
      />

      <main className="main-content">
        {activeView === 'studio' && (
          <StudioView
            text={text}
            onChangeText={setText}
            settings={settings}
            onChangeSettings={handleChangeSettings}
            userGlyphs={userGlyphs}
            defaultPool={defaultPool}
            combinations={combinations}
            tokenizeResult={tokenizeResult}
            pages={pages}
            imageVersion={imageVersion}
            onDrawMissing={handleDrawMissing}
            onNotify={notify}
          />
        )}

        {activeView === 'canvas' && (
          <CanvasStudio
            userGlyphs={userGlyphs}
            combinations={combinations}
            missingChars={tokenizeResult.missingChars}
            initialSymbol={canvasInitialSymbol}
            pendingTemplateFile={pendingTemplateFile}
            onConsumePendingTemplateFile={handleConsumePendingTemplateFile}
            onSaveVariants={handleSaveVariants}
            onBulkImport={handleBulkImport}
            onNotify={notify}
          />
        )}

        {activeView === 'combinations' && (
          <CombinationsView
            combinations={combinations}
            userGlyphs={userGlyphs}
            defaultPool={defaultPool}
            settings={settings}
            onChangeSettings={handleChangeSettings}
            onAddCombination={handleAddCombination}
            onRemoveCombination={handleRemoveCombination}
            onDrawSymbol={handleDrawSymbol}
            onNotify={notify}
          />
        )}

        {activeView === 'pack' && (
          <PackManagerView
            userGlyphs={userGlyphs}
            defaultPool={defaultPool}
            combinations={combinations}
            settings={settings}
            onChangeSettings={handleChangeSettings}
            onDrawSymbol={handleDrawSymbol}
            onUploadTemplateFile={handleUploadTemplateFromPack}
            onDeleteSymbol={handleDeleteSymbol}
            onClearAll={handleClearAll}
            onImportPack={handleImportPack}
            onNotify={notify}
          />
        )}
      </main>

      {toast && (
        <div className="status-toast" role="status">
          {toast}
        </div>
      )}
    </div>
  );
};

export default App;
