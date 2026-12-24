import React from 'react';
import { RotateCcw, X } from 'lucide-react';
import {
  DEFAULT_RENDER_SETTINGS,
  PAGE_DIMENSIONS,
  PaperStyle,
  RenderSettings,
} from '../types/handwriting';

interface SettingsPanelProps {
  settings: RenderSettings;
  onChange: (patch: Partial<RenderSettings>) => void;
  onClose: () => void;
}

const INK_PRESETS = [
  { color: '#1E3A5F', label: 'Azul estilográfica' },
  { color: '#1F242B', label: 'Grafito oscuro' },
  { color: '#0F172A', label: 'Negro tinta' },
  { color: '#254E96', label: 'Azul tablet' },
  { color: '#3B2F2F', label: 'Sepia' },
  { color: '#1F5C43', label: 'Verde bosque' },
  { color: '#E6EAF0', label: 'Tiza clara (hoja oscura)' },
];

const PAPER_OPTIONS: { value: PaperStyle; label: string }[] = [
  { value: 'lined', label: 'Rayada con margen' },
  { value: 'grid', label: 'Cuadrícula' },
  { value: 'dotted', label: 'Punteada (bullet)' },
  { value: 'cream', label: 'Crema rayada' },
  { value: 'blank', label: 'Blanca lisa' },
  { value: 'dark-lined', label: 'Tablet oscura (rayada)' },
  { value: 'dark-grid', label: 'Tablet oscura (cuadrícula)' },
];

export const SettingsPanel: React.FC<SettingsPanelProps> = ({
  settings,
  onChange,
  onClose,
}) => {
  const [strokeWeightDraft, setStrokeWeightDraft] = React.useState(settings.strokeWeight);

  React.useEffect(() => {
    setStrokeWeightDraft(settings.strokeWeight);
  }, [settings.strokeWeight]);

  React.useEffect(() => {
    if (strokeWeightDraft === settings.strokeWeight) return;
    const id = window.setTimeout(() => {
      onChange({ strokeWeight: strokeWeightDraft });
    }, 120);
    return () => window.clearTimeout(id);
  }, [strokeWeightDraft, settings.strokeWeight, onChange]);

  return (
    <aside className="settings-panel" aria-label="Parámetros de aleatoriedad y hoja">
      <div className="pane-toolbar">
        <span className="pane-title">Parámetros</span>
        <div className="toolbar-group">
          <button
            className="btn btn-sm"
            title="Restaurar valores por defecto"
            onClick={() => onChange({ ...DEFAULT_RENDER_SETTINGS, seed: settings.seed })}
          >
            <RotateCcw size={13} />
          </button>
          <button className="btn btn-sm" onClick={onClose} title="Ocultar panel">
            <X size={13} />
          </button>
        </div>
      </div>

      <div className="settings-scroll">
        <div className="settings-section">
          <span className="section-label">Aleatoriedad humana</span>

          <label className="control-row">
            <span className="control-header">
              <span>Traslación eje X</span>
              <span className="control-value">±{settings.jitterX.toFixed(1)} px</span>
            </span>
            <input
              type="range"
              min={0}
              max={6}
              step={0.1}
              value={settings.jitterX}
              onChange={(e) => onChange({ jitterX: Number(e.target.value) })}
            />
          </label>

          <label className="control-row">
            <span className="control-header">
              <span>Traslación eje Y</span>
              <span className="control-value">±{settings.jitterY.toFixed(1)} px</span>
            </span>
            <input
              type="range"
              min={0}
              max={7}
              step={0.1}
              value={settings.jitterY}
              onChange={(e) => onChange({ jitterY: Number(e.target.value) })}
            />
          </label>

          <label className="control-row">
            <span className="control-header">
              <span>Rotación por letra</span>
              <span className="control-value">±{settings.rotationJitter.toFixed(1)}°</span>
            </span>
            <input
              type="range"
              min={0}
              max={10}
              step={0.1}
              value={settings.rotationJitter}
              onChange={(e) => onChange({ rotationJitter: Number(e.target.value) })}
            />
          </label>

          <label className="control-row">
            <span className="control-header">
              <span>Variación de escala</span>
              <span className="control-value">±{Math.round(settings.scaleJitter * 100)}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={0.2}
              step={0.01}
              value={settings.scaleJitter}
              onChange={(e) => onChange({ scaleJitter: Number(e.target.value) })}
            />
          </label>

          <label className="control-row">
            <span className="control-header">
              <span>Curvatura del renglón</span>
              <span className="control-value">{settings.lineCurvature.toFixed(1)} px</span>
            </span>
            <input
              type="range"
              min={0}
              max={12}
              step={0.2}
              value={settings.lineCurvature}
              onChange={(e) => onChange({ lineCurvature: Number(e.target.value) })}
            />
          </label>

          <label className="control-row">
            <span className="control-header">
              <span>Deriva de línea</span>
              <span className="control-value">±{settings.lineDrift.toFixed(1)} px</span>
            </span>
            <input
              type="range"
              min={0}
              max={10}
              step={0.2}
              value={settings.lineDrift}
              onChange={(e) => onChange({ lineDrift: Number(e.target.value) })}
            />
          </label>

          <label className="control-row">
            <span className="control-header">
              <span>Prob. de combinaciones</span>
              <span className="control-value">{Math.round(settings.ligatureProbability * 100)}%</span>
            </span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={settings.ligatureProbability}
              onChange={(e) => onChange({ ligatureProbability: Number(e.target.value) })}
            />
          </label>
        </div>

        <div className="settings-section">
          <span className="section-label">Tipografía y espaciado</span>

          <label className="control-row">
            <span className="control-header">
              <span>Tamaño de letra</span>
              <span className="control-value">{settings.fontSize} px</span>
            </span>
            <input
              type="range"
              min={12}
              max={68}
              step={1}
              value={settings.fontSize}
              onChange={(e) => onChange({ fontSize: Number(e.target.value) })}
            />
          </label>

          <label className="control-row">
            <span className="control-header">
              <span>Grosor del trazo</span>
              <span className="control-value">{strokeWeightDraft.toFixed(1)}×</span>
            </span>
            <input
              type="range"
              min={0.4}
              max={2.2}
              step={0.1}
              value={strokeWeightDraft}
              onChange={(e) => setStrokeWeightDraft(Number(e.target.value))}
            />
          </label>

          <label className="control-row">
            <span className="control-header">
              <span>Interlineado</span>
              <span className="control-value">{settings.lineHeight.toFixed(2)}×</span>
            </span>
            <input
              type="range"
              min={1.15}
              max={2.4}
              step={0.05}
              value={settings.lineHeight}
              onChange={(e) => onChange({ lineHeight: Number(e.target.value) })}
            />
          </label>

          <label className="control-row">
            <span className="control-header">
              <span>Espacio entre letras</span>
              <span className="control-value">{settings.letterSpacing.toFixed(1)} px</span>
            </span>
            <input
              type="range"
              min={-4}
              max={10}
              step={0.2}
              value={settings.letterSpacing}
              onChange={(e) => onChange({ letterSpacing: Number(e.target.value) })}
            />
          </label>

          <label className="control-row">
            <span className="control-header">
              <span>Espacio entre palabras</span>
              <span className="control-value">{settings.wordSpacing.toFixed(2)}×</span>
            </span>
            <input
              type="range"
              min={0.5}
              max={2}
              step={0.05}
              value={settings.wordSpacing}
              onChange={(e) => onChange({ wordSpacing: Number(e.target.value) })}
            />
          </label>
        </div>

        <div className="settings-section">
          <span className="section-label">Hoja y tinta</span>

          <label className="field">
            <span>Estilo de hoja (tablet)</span>
            <select
              className="select-input"
              value={settings.paperStyle}
              onChange={(e) => onChange({ paperStyle: e.target.value as PaperStyle })}
            >
              {PAPER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label className="field">
            <span>Formato de página</span>
            <select
              className="select-input"
              value={settings.pageSize}
              onChange={(e) =>
                onChange({ pageSize: e.target.value as 'a4' | 'letter' })
              }
            >
              {Object.entries(PAGE_DIMENSIONS).map(([key, info]) => (
                <option key={key} value={key}>
                  {info.label}
                </option>
              ))}
            </select>
          </label>

          <div className="control-row">
            <span className="control-header">
              <span>Color de tinta</span>
              <span className="control-value">{settings.inkColor}</span>
            </span>
            <div className="ink-swatches">
              {INK_PRESETS.map((preset) => (
                <button
                  key={preset.color}
                  type="button"
                  className={`ink-swatch ${settings.inkColor.toLowerCase() === preset.color.toLowerCase() ? 'active' : ''}`}
                  style={{ background: preset.color }}
                  title={preset.label}
                  onClick={() => onChange({ inkColor: preset.color })}
                />
              ))}
              <input
                type="color"
                value={settings.inkColor}
                onChange={(e) => onChange({ inkColor: e.target.value })}
                title="Color personalizado"
                style={{ width: 26, height: 26, border: 'none', padding: 0, background: 'transparent', cursor: 'pointer' }}
              />
            </div>
          </div>

          <label className="control-row">
            <span className="control-header">
              <span>Opacidad de tinta</span>
              <span className="control-value">{Math.round(settings.inkOpacity * 100)}%</span>
            </span>
            <input
              type="range"
              min={0.4}
              max={1}
              step={0.02}
              value={settings.inkOpacity}
              onChange={(e) => onChange({ inkOpacity: Number(e.target.value) })}
            />
          </label>
        </div>

        <div className="settings-section">
          <span className="section-label">Opciones del motor</span>

          <label className="toggle-row">
            <span>Usar pool base como respaldo</span>
            <input
              type="checkbox"
              checked={settings.useDefaultPool}
              onChange={(e) => onChange({ useDefaultPool: e.target.checked })}
            />
          </label>

          <label className="toggle-row">
            <span>Marcar caracteres faltantes</span>
            <input
              type="checkbox"
              checked={settings.showMissingMarkers}
              onChange={(e) => onChange({ showMissingMarkers: e.target.checked })}
            />
          </label>

          <div className="control-row">
            <span className="control-header">
              <span>Semilla aleatoria</span>
              <span className="control-value">#{settings.seed}</span>
            </span>
            <input
              type="number"
              className="number-input"
              value={settings.seed}
              onChange={(e) => onChange({ seed: Number(e.target.value) || 1 })}
            />
          </div>
        </div>
      </div>
    </aside>
  );
};
