import React from 'react';
import {
  Download,
  Feather,
  Grid3X3,
  Layers,
  Moon,
  Shuffle,
  Sparkles,
  Sun,
} from 'lucide-react';
import { AppView, ThemeMode } from '../types/handwriting';

interface HeaderProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  theme: ThemeMode;
  onToggleTheme: () => void;
  missingCount: number;
  onRerollSeed: () => void;
  onExportPdf: () => void;
  isExporting: boolean;
}

export const Header: React.FC<HeaderProps> = ({
  activeView,
  onSelectView,
  theme,
  onToggleTheme,
  missingCount,
  onRerollSeed,
  onExportPdf,
  isExporting,
}) => {
  return (
    <header className="app-header">
      <div className="brand">
        <div className="brand-mark" aria-hidden="true">
          <Feather size={18} />
        </div>
        <div className="brand-text">
          <span className="brand-title">HandWriter-inator</span>
          <span className="brand-subtitle">Transcripción manuscrita orgánica</span>
        </div>
      </div>

      <nav className="header-nav" aria-label="Secciones principales">
        <button
          className={`nav-tab ${activeView === 'studio' ? 'active' : ''}`}
          onClick={() => onSelectView('studio')}
        >
          <Feather size={15} />
          Estudio
        </button>
        <button
          className={`nav-tab ${activeView === 'canvas' ? 'active' : ''}`}
          onClick={() => onSelectView('canvas')}
        >
          <Grid3X3 size={15} />
          Canvas a×b
          {missingCount > 0 && <span className="nav-badge">{missingCount}</span>}
        </button>
        <button
          className={`nav-tab ${activeView === 'combinations' ? 'active' : ''}`}
          onClick={() => onSelectView('combinations')}
        >
          <Sparkles size={15} />
          Combinaciones
        </button>
        <button
          className={`nav-tab ${activeView === 'pack' ? 'active' : ''}`}
          onClick={() => onSelectView('pack')}
        >
          <Layers size={15} />
          Paquete
        </button>
      </nav>

      <div className="header-actions">
        <button
          className="btn btn-sm"
          onClick={onRerollSeed}
          title="Generar nueva variación aleatoria del documento"
        >
          <Shuffle size={14} />
          Variar azar
        </button>
        <button
          className="btn btn-primary btn-sm"
          onClick={onExportPdf}
          disabled={isExporting}
          title="Exportar todas las páginas a PDF"
        >
          <Download size={14} />
          {isExporting ? 'Exportando…' : 'Exportar PDF'}
        </button>
        <button
          className="btn btn-icon"
          onClick={onToggleTheme}
          title={theme === 'light' ? 'Cambiar a modo oscuro' : 'Cambiar a modo claro'}
          aria-label="Cambiar tema"
        >
          {theme === 'light' ? <Moon size={16} /> : <Sun size={16} />}
        </button>
      </div>
    </header>
  );
};
