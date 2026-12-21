import React, { useState } from 'react';
import { PenTool, Plus, Trash2 } from 'lucide-react';
import { GlyphStore, RenderSettings } from '../types/handwriting';

interface CombinationsViewProps {
  combinations: string[];
  userGlyphs: GlyphStore;
  defaultPool: GlyphStore;
  settings: RenderSettings;
  onChangeSettings: (patch: Partial<RenderSettings>) => void;
  onAddCombination: (combo: string) => Promise<void>;
  onRemoveCombination: (combo: string) => Promise<void>;
  onDrawSymbol: (symbol: string) => void;
  onNotify: (msg: string) => void;
}

export const CombinationsView: React.FC<CombinationsViewProps> = ({
  combinations,
  userGlyphs,
  defaultPool,
  settings,
  onChangeSettings,
  onAddCombination,
  onRemoveCombination,
  onDrawSymbol,
  onNotify,
}) => {
  const [newCombo, setNewCombo] = useState('');

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newCombo.trim();
    if (cleaned.length < 2) {
      onNotify('Una combinación debe tener al menos 2 caracteres (ej. "al", "la", "que").');
      return;
    }
    if (combinations.includes(cleaned)) {
      onNotify(`La combinación "${cleaned}" ya está en la lista.`);
      return;
    }
    await onAddCombination(cleaned);
    setNewCombo('');
    onNotify(`Añadida la combinación "${cleaned}".`);
  };

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-hero">
          <div>
            <h1>Combinaciones y ligaduras personalizadas</h1>
            <p>
              Define pares o secuencias de letras (por ejemplo <code>al</code>, <code>la</code>, <code>de</code>, <code>que</code>). Al escribir, el motor lanza un dado según tu probabilidad configurada para decidir si usa la combinación unida o cada letra por separado.
            </p>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          <form onSubmit={handleAdd} style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <input
              className="text-input"
              style={{ maxWidth: 260, fontFamily: '"JetBrains Mono", monospace' }}
              placeholder="Ej: al, la, qu, tion, er…"
              value={newCombo}
              onChange={(e) => setNewCombo(e.target.value)}
            />
            <button type="submit" className="btn btn-primary">
              <Plus size={14} />
              Agregar combinación
            </button>
          </form>

          <label className="control-row" style={{ maxWidth: 420 }}>
            <span className="control-header">
              <span>Probabilidad global de reemplazo</span>
              <span className="control-value">{Math.round(settings.ligatureProbability * 100)}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.ligatureProbability}
              onChange={(e) => onChangeSettings({ ligatureProbability: Number(e.target.value) })}
            />
          </label>
        </div>

        <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {combinations.length === 0 ? (
            <p style={{ color: 'var(--text-muted)', margin: 0 }}>
              Aún no tienes combinaciones configuradas. Agrega tu primer par arriba.
            </p>
          ) : (
            combinations.map((combo) => {
              const userCount = userGlyphs[combo]?.length ?? 0;
              const defCount = defaultPool[combo]?.length ?? 0;
              const previewVars = userCount > 0 ? userGlyphs[combo] : defaultPool[combo] ?? [];

              return (
                <div key={combo} className="combo-row">
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minWidth: 220 }}>
                    <span
                      style={{
                        fontFamily: '"JetBrains Mono", monospace',
                        fontSize: 20,
                        fontWeight: 700,
                        minWidth: 48,
                        textAlign: 'center',
                        padding: '4px 8px',
                        borderRadius: 8,
                        background: 'var(--bg-panel)',
                        border: '1px solid var(--border)',
                      }}
                    >
                      {combo}
                    </span>

                    <div className="variant-strip" style={{ flex: 1 }}>
                      {previewVars.length === 0 ? (
                        <span style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                          Sin variantes dibujadas aún
                        </span>
                      ) : (
                        previewVars.slice(0, 6).map((v) => (
                          <div key={v.id} className="variant-thumb">
                            <img src={v.dataUrl} alt={combo} />
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="toolbar-group">
                    <span className={`count-badge ${userCount >= 10 ? 'ok' : userCount > 0 ? 'low' : 'neutral'}`}>
                      {userCount > 0
                        ? `${userCount} propias`
                        : defCount > 0
                        ? `${defCount} base`
                        : '0 variantes'}
                    </span>
                    <button className="btn btn-sm" onClick={() => onDrawSymbol(combo)}>
                      <PenTool size={13} />
                      Dibujar
                    </button>
                    <button
                      className="btn btn-danger btn-sm"
                      onClick={() => onRemoveCombination(combo)}
                      title={`Eliminar "${combo}"`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
