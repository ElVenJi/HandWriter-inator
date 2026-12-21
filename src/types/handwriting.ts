export type PaperStyle =
  | 'lined'
  | 'grid'
  | 'dotted'
  | 'blank'
  | 'cream'
  | 'dark-grid'
  | 'dark-lined';

export type PageSize = 'a4' | 'letter';

export type ThemeMode = 'light' | 'dark';

export type AppView = 'studio' | 'canvas' | 'combinations' | 'pack';

export interface GlyphVariant {
  id: string;
  /** PNG data URL with transparent background; alpha encodes ink density */
  dataUrl: string;
  /** Intrinsic image width in pixels */
  width: number;
  /** Intrinsic image height in pixels */
  height: number;
  /** Distance from top to baseline as a fraction of height (0..1) */
  baselineRatio: number;
  createdAt: number;
}

/**
 * Keys of length 1 are individual characters; keys of length >= 2 are
 * custom multi-character combinations / ligatures (e.g. "al", "la", "que").
 */
export type GlyphStore = Record<string, GlyphVariant[]>;

export interface GlyphPackFile {
  format: 'handwriter-inator-pack';
  version: 1;
  name: string;
  exportedAt: string;
  recommendedVariants: number;
  glyphs: GlyphStore;
  combinations: string[];
}

export interface RenderSettings {
  fontSize: number;          // Base glyph height in px (at scale=1)
  strokeWeight: number;      // Stroke thickness multiplier (0.4..2.2)
  lineHeight: number;        // Line height multiplier (e.g. 1.55)
  letterSpacing: number;     // Extra horizontal gap between glyphs (px)
  wordSpacing: number;       // Space width multiplier (e.g. 1.0)
  jitterX: number;           // Max random horizontal offset (px)
  jitterY: number;           // Max random vertical offset (px)
  rotationJitter: number;    // Max random rotation (degrees)
  scaleJitter: number;       // Max random scale deviation (0..0.3)
  lineCurvature: number;     // Amplitude of smooth sinusoidal line wave (px)
  lineDrift: number;         // Subtle cumulative vertical slope across a line (px)
  ligatureProbability: number; // Probability (0..1) of replacing a matching combination
  inkColor: string;          // Hex color of pen ink
  inkOpacity: number;        // 0.3..1.0
  paperStyle: PaperStyle;
  pageSize: PageSize;
  marginTop: number;
  marginBottom: number;
  marginLeft: number;
  marginRight: number;
  seed: number;
  useDefaultPool: boolean;
  showMissingMarkers: boolean;
}

export const DEFAULT_RENDER_SETTINGS: RenderSettings = {
  fontSize: 34,
  strokeWeight: 1.0,
  lineHeight: 1.5,
  letterSpacing: 1.2,
  wordSpacing: 0.95,
  jitterX: 1.4,
  jitterY: 1.8,
  rotationJitter: 2.2,
  scaleJitter: 0.05,
  lineCurvature: 2.2,
  lineDrift: 1.6,
  ligatureProbability: 0.65,
  inkColor: '#1E3A5F',
  inkOpacity: 0.94,
  paperStyle: 'lined',
  pageSize: 'a4',
  marginTop: 72,
  marginBottom: 60,
  marginLeft: 66,
  marginRight: 52,
  seed: 4219,
  useDefaultPool: true,
  showMissingMarkers: true,
};

export const DEFAULT_COMBINATIONS: string[] = [
  'la',
  'al',
  'de',
  'el',
  'en',
  'es',
  'qu',
  'ch',
];

export const PAGE_DIMENSIONS: Record<PageSize, { width: number; height: number; label: string }> = {
  a4: { width: 794, height: 1123, label: 'A4 (210 × 297 mm)' },
  letter: { width: 816, height: 1056, label: 'Carta (8.5 × 11 in)' },
};

export const SAMPLE_TEXT = `Apuntes de laboratorio — HandWriter-inator

Hola, esta es una vista previa en tiempo real de escritura manuscrita digital.
Cada letra se elige aleatoriamente entre distintas variantes para romper la repetición artificial de una fuente normal.

Prueba a escribir combinaciones como "la", "al", "de", "el", "en", "es", "qu" o "ch": según la probabilidad configurada, el motor decidirá si usar la ligadura completa o las letras por separado.

También puedes ajustar en el panel lateral:
- Traslación en X e Y (pequeños desvíos al apoyar el lápiz)
- Curvatura suave y deriva vertical de cada renglón
- Rotación leve y variación de escala
- Color y opacidad de tinta, tipo de hoja y semilla aleatoria

Cuando subas tu propio paquete de trazos desde "Canvas a×b", el sistema priorizará tu letra y te avisará si falta algún carácter.`;

export type TokenKind = 'glyph' | 'space' | 'newline' | 'missing';

export interface LayoutToken {
  kind: TokenKind;
  text: string;
  /** Source of the glyph variant */
  source?: 'user' | 'default';
  variant?: GlyphVariant;
  isCombination?: boolean;
  /** Deterministic line/char coordinates for stable jitter during live editing */
  sourceLine: number;
  sourceIndex: number;
}

export interface TokenizeResult {
  tokens: LayoutToken[];
  missingChars: string[];
  stats: {
    totalGlyphs: number;
    userGlyphs: number;
    defaultGlyphs: number;
    missingCount: number;
    combinationsApplied: number;
    combinationOpportunities: number;
  };
}
