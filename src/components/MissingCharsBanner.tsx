import React from 'react';
import { AlertTriangle, PenTool } from 'lucide-react';

interface MissingCharsBannerProps {
  missingChars: string[];
  useDefaultPool: boolean;
  onDrawMissing: (chars: string[]) => void;
  onEnableDefaultPool: () => void;
}

export const MissingCharsBanner: React.FC<MissingCharsBannerProps> = ({
  missingChars,
  useDefaultPool,
  onDrawMissing,
  onEnableDefaultPool,
}) => {
  if (missingChars.length === 0) return null;

  return (
    <div className="missing-banner" role="alert">
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
        <AlertTriangle size={16} />
        <span>
          <strong>{missingChars.length}</strong>{' '}
          {missingChars.length === 1 ? 'carácter no está' : 'caracteres no están'} en tu paquete:
        </span>
        <div className="missing-chars-list">
          {missingChars.slice(0, 18).map((ch) => (
            <span key={ch} className="char-chip" title={`Código U+${ch.charCodeAt(0).toString(16).toUpperCase()}`}>
              {ch}
            </span>
          ))}
          {missingChars.length > 18 && (
            <span style={{ fontSize: 12 }}>+{missingChars.length - 18} más</span>
          )}
        </div>
      </div>

      <div className="toolbar-group">
        {!useDefaultPool && (
          <button className="btn btn-sm" onClick={onEnableDefaultPool}>
            Usar pool base
          </button>
        )}
        <button className="btn btn-warning btn-sm" onClick={() => onDrawMissing(missingChars)}>
          <PenTool size={13} />
          Dibujar faltantes
        </button>
      </div>
    </div>
  );
};
