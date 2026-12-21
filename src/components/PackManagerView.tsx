import React, { useRef, useState } from 'react';
import { Download, PenTool, Trash2, Upload } from 'lucide-react';
import { GlyphStore, RenderSettings } from '../types/handwriting';
import { exportPackAsJson, parsePackFile } from '../storage/glyphDb';

interface PackManagerViewProps {
  userGlyphs: GlyphStore;
  defaultPool: GlyphStore;
  combinations: string[];
  settings: RenderSettings;
  onChangeSettings: (patch: Partial<RenderSettings>) => void;
  onDrawSymbol: (symbol: string) => void;
  onDeleteSymbol: (symbol: string) => Promise<void>;
  onClearAll: () => Promise<void>;
  onImportPack: (glyphs: GlyphStore, combinations: string[]) => Promise<void>;
  onNotify: (msg: string) => void;
}

export const PackManagerView: React.FC<PackManagerViewProps> = ({
  userGlyphs,
  defaultPool,
  combinations,
  settings,
  onChangeSettings,
  onDrawSymbol,
  onDeleteSymbol,
  onClearAll,
  onImportPack,
  onNotify,
}) => {
  const [filter, setFilter] = useState<'user' | 'default'>('user');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const userKeys = Object.keys(userGlyphs).sort((a, b) => a.length - b.length || a.localeCompare(b));
  const defaultKeys = Object.keys(defaultPool).sort((a, b) => a.length - b.length || a.localeCompare(b));
  const totalUserVariants = userKeys.reduce((acc, k) => acc + userGlyphs[k].length, 0);

  const handleImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = await parsePackFile(file);
      await onImportPack(parsed.glyphs, parsed.combinations);
      onNotify(
        `Paquete "${parsed.name}" importado (${Object.keys(parsed.glyphs).length} símbolos).`
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Error al importar paquete.');
    } finally {
      e.target.value = '';
    }
  };

  const keysToShow = filter === 'user' ? userKeys : defaultKeys;
  const activeStore = filter === 'user' ? userGlyphs : defaultPool;

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-hero">
          <div>
            <h1>Paquete de caracteres</h1>
            <p>
              Tus glifos se guardan localmente en tu navegador (IndexedDB). Exporta tu paquete <code>.hwi.json</code> para respaldarlo o compartirlo entre dispositivos.
            </p>
          </div>
          <div className="toolbar-group" style={{ flexWrap: 'wrap' }}>
            <input
              ref={fileRef}
              type="file"
              accept=".json"
              style={{ display: 'none' }}
              onChange={handleImport}
            />
            <button className="btn" onClick={() => fileRef.current?.click()}>
              <Upload size={14} />
              Importar .hwi.json
            </button>
            <button
              className="btn btn-primary"
              disabled={userKeys.length === 0}
              onClick={() => {
                exportPackAsJson(userGlyphs, combinations);
                onNotify('Paquete exportado en formato .hwi.json');
              }}
            >
              <Download size={14} />
              Exportar .hwi.json
            </button>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
            <div>
              <div className="section-label">Símbolos propios</div>
              <div style={{ fontSize: 22, fontWeight: 700 }}>{userKeys.length}</div>
            </div>
            <div>
              <div className="section-label">Variantes propias</div>
              <div style={{ fontSize: 22, fontWeight: 700 }}>{totalUserVariants}</div>
            </div>
            <div>
              <div className="section-label">Pool base disponible</div>
              <div style={{ fontSize: 22, fontWeight: 700 }}>{defaultKeys.length}</div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
            <label className="toggle-row" style={{ gap: 10 }}>
              <span>Usar pool base como respaldo</span>
              <input
                type="checkbox"
                checked={settings.useDefaultPool}
                onChange={(e) => onChangeSettings({ useDefaultPool: e.target.checked })}
              />
            </label>
            {userKeys.length > 0 && (
              <button
                className="btn btn-danger btn-sm"
                onClick={() => {
                  if (confirm('¿Eliminar todos tus glifos propios guardados en este navegador?')) {
                    void onClearAll();
                  }
                }}
              >
                <Trash2 size={13} />
                Vaciar mis glifos
              </button>
            )}
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <div className="segmented" style={{ alignSelf: 'flex-start' }}>
            <button className={filter === 'user' ? 'active' : ''} onClick={() => setFilter('user')}>
              Mis glifos ({userKeys.length})
            </button>
            <button className={filter === 'default' ? 'active' : ''} onClick={() => setFilter('default')}>
              Pool base incluido ({defaultKeys.length})
            </button>
          </div>

          {keysToShow.length === 0 ? (
            <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)' }}>
              Todavía no has dibujado o importado glifos propios. Ve a <strong>Canvas a×b</strong> para crear tus primeras variantes; mientras tanto, el pool base te permite probar todo de inmediato.
            </div>
          ) : (
            <div className="glyph-grid">
              {keysToShow.map((key) => {
                const variants = activeStore[key] ?? [];
                return (
                  <div key={key} className="glyph-card">
                    <div className="glyph-card-header">
                      <span className="glyph-symbol">{key}</span>
                      <span className={`count-badge ${variants.length >= 10 ? 'ok' : 'low'}`}>
                        {variants.length} var.
                      </span>
                    </div>

                    <div className="variant-strip">
                      {variants.slice(0, 6).map((v) => (
                        <div key={v.id} className="variant-thumb">
                          <img src={v.dataUrl} alt={key} />
                        </div>
                      ))}
                    </div>

                    <div className="toolbar-group" style={{ justifyContent: 'space-between' }}>
                      <button className="btn btn-sm" onClick={() => onDrawSymbol(key)}>
                        <PenTool size={12} />
                        Añadir más
                      </button>
                      {filter === 'user' && (
                        <button
                          className="btn btn-danger btn-sm"
                          onClick={() => onDeleteSymbol(key)}
                          title={`Eliminar variantes de "${key}"`}
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
