import { GlyphStore, GlyphVariant } from '../types/handwriting';
import { createSeededRng, hashString } from './prng';

/**
 * Stroke polyline coordinates in normalized box:
 * x in [0, widthFactor], y in [0, 1]
 * Baseline is at y = 0.72, x-height top at y = 0.36, cap/ascender top at y = 0.14, descender bottom at y = 0.94.
 */
type Point = [number, number];
type Stroke = Point[];

interface GlyphDef {
  w: number;
  strokes: Stroke[];
}

const BASELINE = 0.72;

const GLYPH_DEFS: Record<string, GlyphDef> = {
  // Lowercase a-z
  a: { w: 0.56, strokes: [
    [[0.46, 0.43], [0.35, 0.37], [0.19, 0.40], [0.11, 0.54], [0.13, 0.67], [0.25, 0.73], [0.39, 0.66], [0.46, 0.52]],
    [[0.47, 0.38], [0.46, 0.64], [0.49, 0.72], [0.55, 0.68]],
  ]},
  b: { w: 0.54, strokes: [
    [[0.14, 0.14], [0.13, 0.52], [0.14, 0.72]],
    [[0.14, 0.48], [0.26, 0.38], [0.41, 0.41], [0.47, 0.54], [0.42, 0.68], [0.26, 0.73], [0.14, 0.66]],
  ]},
  c: { w: 0.46, strokes: [
    [[0.42, 0.43], [0.32, 0.37], [0.17, 0.41], [0.10, 0.55], [0.14, 0.68], [0.28, 0.73], [0.43, 0.67]],
  ]},
  d: { w: 0.54, strokes: [
    [[0.45, 0.44], [0.33, 0.38], [0.18, 0.42], [0.11, 0.55], [0.15, 0.69], [0.29, 0.73], [0.43, 0.65]],
    [[0.47, 0.14], [0.45, 0.52], [0.46, 0.72], [0.52, 0.69]],
  ]},
  e: { w: 0.50, strokes: [
    [[0.11, 0.54], [0.44, 0.51], [0.43, 0.41], [0.31, 0.37], [0.16, 0.42], [0.10, 0.56], [0.15, 0.69], [0.30, 0.73], [0.44, 0.66]],
  ]},
  f: { w: 0.38, strokes: [
    [[0.36, 0.19], [0.28, 0.14], [0.21, 0.21], [0.20, 0.50], [0.19, 0.72]],
    [[0.09, 0.40], [0.34, 0.38]],
  ]},
  g: { w: 0.52, strokes: [
    [[0.44, 0.43], [0.32, 0.37], [0.16, 0.41], [0.10, 0.55], [0.14, 0.68], [0.29, 0.72], [0.43, 0.63]],
    [[0.45, 0.39], [0.44, 0.72], [0.41, 0.87], [0.30, 0.94], [0.16, 0.92], [0.11, 0.85]],
  ]},
  h: { w: 0.54, strokes: [
    [[0.14, 0.14], [0.13, 0.50], [0.13, 0.72]],
    [[0.14, 0.51], [0.26, 0.39], [0.39, 0.39], [0.44, 0.49], [0.45, 0.72], [0.50, 0.69]],
  ]},
  i: { w: 0.24, strokes: [
    [[0.12, 0.40], [0.11, 0.64], [0.15, 0.72]],
    [[0.12, 0.24], [0.13, 0.26]],
  ]},
  j: { w: 0.28, strokes: [
    [[0.19, 0.40], [0.19, 0.74], [0.16, 0.89], [0.07, 0.94], [0.02, 0.89]],
    [[0.19, 0.24], [0.20, 0.26]],
  ]},
  k: { w: 0.50, strokes: [
    [[0.14, 0.14], [0.13, 0.52], [0.14, 0.72]],
    [[0.42, 0.38], [0.24, 0.51], [0.14, 0.55], [0.28, 0.60], [0.45, 0.72]],
  ]},
  l: { w: 0.24, strokes: [
    [[0.12, 0.14], [0.11, 0.54], [0.12, 0.69], [0.19, 0.72]],
  ]},
  m: { w: 0.78, strokes: [
    [[0.10, 0.40], [0.10, 0.72]],
    [[0.10, 0.49], [0.21, 0.38], [0.33, 0.40], [0.38, 0.51], [0.39, 0.72]],
    [[0.39, 0.49], [0.50, 0.38], [0.62, 0.40], [0.68, 0.51], [0.69, 0.72], [0.74, 0.68]],
  ]},
  n: { w: 0.54, strokes: [
    [[0.12, 0.40], [0.11, 0.72]],
    [[0.12, 0.49], [0.24, 0.38], [0.38, 0.39], [0.44, 0.50], [0.45, 0.72], [0.50, 0.69]],
  ]},
  o: { w: 0.50, strokes: [
    [[0.26, 0.37], [0.13, 0.43], [0.10, 0.56], [0.15, 0.69], [0.28, 0.73], [0.41, 0.67], [0.44, 0.53], [0.38, 0.41], [0.25, 0.37]],
  ]},
  p: { w: 0.54, strokes: [
    [[0.13, 0.39], [0.13, 0.72], [0.12, 0.94]],
    [[0.14, 0.47], [0.27, 0.38], [0.42, 0.42], [0.47, 0.55], [0.41, 0.68], [0.25, 0.73], [0.14, 0.67]],
  ]},
  q: { w: 0.54, strokes: [
    [[0.44, 0.44], [0.31, 0.37], [0.16, 0.42], [0.11, 0.56], [0.16, 0.69], [0.30, 0.73], [0.44, 0.65]],
    [[0.45, 0.39], [0.45, 0.72], [0.44, 0.94], [0.51, 0.87]],
  ]},
  r: { w: 0.38, strokes: [
    [[0.12, 0.40], [0.11, 0.72]],
    [[0.12, 0.51], [0.20, 0.40], [0.31, 0.38], [0.36, 0.42]],
  ]},
  s: { w: 0.44, strokes: [
    [[0.39, 0.42], [0.29, 0.37], [0.15, 0.40], [0.12, 0.48], [0.22, 0.54], [0.36, 0.58], [0.40, 0.66], [0.30, 0.73], [0.14, 0.71], [0.09, 0.66]],
  ]},
  t: { w: 0.36, strokes: [
    [[0.19, 0.19], [0.18, 0.58], [0.20, 0.70], [0.30, 0.72], [0.35, 0.67]],
    [[0.07, 0.39], [0.33, 0.37]],
  ]},
  u: { w: 0.54, strokes: [
    [[0.12, 0.40], [0.11, 0.60], [0.16, 0.71], [0.28, 0.73], [0.40, 0.64], [0.45, 0.50]],
    [[0.46, 0.39], [0.45, 0.64], [0.49, 0.72]],
  ]},
  v: { w: 0.48, strokes: [
    [[0.09, 0.39], [0.24, 0.72], [0.26, 0.72], [0.43, 0.39]],
  ]},
  w: { w: 0.72, strokes: [
    [[0.08, 0.39], [0.19, 0.72], [0.35, 0.47], [0.51, 0.72], [0.66, 0.39]],
  ]},
  x: { w: 0.46, strokes: [
    [[0.10, 0.39], [0.40, 0.72]],
    [[0.40, 0.39], [0.09, 0.72]],
  ]},
  y: { w: 0.48, strokes: [
    [[0.10, 0.40], [0.24, 0.70]],
    [[0.42, 0.39], [0.26, 0.72], [0.17, 0.90], [0.09, 0.94]],
  ]},
  z: { w: 0.46, strokes: [
    [[0.10, 0.40], [0.40, 0.39], [0.10, 0.72], [0.42, 0.71]],
  ]},

  // Uppercase A-Z
  A: { w: 0.64, strokes: [
    [[0.09, 0.72], [0.32, 0.14], [0.55, 0.72]],
    [[0.18, 0.52], [0.47, 0.50]],
  ]},
  B: { w: 0.58, strokes: [
    [[0.13, 0.14], [0.12, 0.72]],
    [[0.13, 0.15], [0.36, 0.14], [0.47, 0.23], [0.44, 0.36], [0.28, 0.42], [0.13, 0.42], [0.39, 0.43], [0.50, 0.55], [0.45, 0.68], [0.28, 0.72], [0.12, 0.71]],
  ]},
  C: { w: 0.56, strokes: [
    [[0.49, 0.22], [0.38, 0.14], [0.21, 0.18], [0.11, 0.34], [0.10, 0.55], [0.19, 0.69], [0.36, 0.73], [0.50, 0.65]],
  ]},
  D: { w: 0.60, strokes: [
    [[0.13, 0.14], [0.12, 0.72]],
    [[0.13, 0.15], [0.35, 0.15], [0.49, 0.28], [0.52, 0.47], [0.45, 0.64], [0.28, 0.72], [0.12, 0.72]],
  ]},
  E: { w: 0.52, strokes: [
    [[0.13, 0.14], [0.12, 0.72]],
    [[0.13, 0.15], [0.44, 0.14]],
    [[0.13, 0.42], [0.38, 0.41]],
    [[0.12, 0.72], [0.45, 0.71]],
  ]},
  F: { w: 0.50, strokes: [
    [[0.13, 0.14], [0.12, 0.72]],
    [[0.13, 0.15], [0.44, 0.14]],
    [[0.13, 0.43], [0.37, 0.42]],
  ]},
  G: { w: 0.62, strokes: [
    [[0.51, 0.22], [0.39, 0.14], [0.21, 0.18], [0.11, 0.36], [0.11, 0.57], [0.22, 0.70], [0.40, 0.72], [0.52, 0.61], [0.52, 0.46], [0.35, 0.46]],
  ]},
  H: { w: 0.60, strokes: [
    [[0.13, 0.14], [0.12, 0.72]],
    [[0.49, 0.14], [0.48, 0.72]],
    [[0.13, 0.43], [0.48, 0.42]],
  ]},
  I: { w: 0.34, strokes: [
    [[0.17, 0.15], [0.16, 0.72]],
    [[0.07, 0.15], [0.28, 0.14]],
    [[0.07, 0.72], [0.28, 0.71]],
  ]},
  J: { w: 0.46, strokes: [
    [[0.36, 0.15], [0.36, 0.56], [0.32, 0.69], [0.20, 0.73], [0.09, 0.67], [0.07, 0.59]],
    [[0.19, 0.15], [0.43, 0.14]],
  ]},
  K: { w: 0.56, strokes: [
    [[0.13, 0.14], [0.12, 0.72]],
    [[0.48, 0.15], [0.14, 0.46], [0.50, 0.72]],
  ]},
  L: { w: 0.50, strokes: [
    [[0.13, 0.14], [0.12, 0.71], [0.44, 0.71]],
  ]},
  M: { w: 0.76, strokes: [
    [[0.10, 0.72], [0.14, 0.14], [0.38, 0.52], [0.62, 0.14], [0.67, 0.72]],
  ]},
  N: { w: 0.60, strokes: [
    [[0.13, 0.72], [0.14, 0.14], [0.49, 0.72], [0.50, 0.14]],
  ]},
  O: { w: 0.62, strokes: [
    [[0.32, 0.14], [0.15, 0.23], [0.10, 0.44], [0.16, 0.65], [0.33, 0.73], [0.50, 0.64], [0.54, 0.43], [0.47, 0.22], [0.31, 0.14]],
  ]},
  P: { w: 0.54, strokes: [
    [[0.13, 0.14], [0.12, 0.72]],
    [[0.13, 0.15], [0.36, 0.15], [0.47, 0.25], [0.45, 0.39], [0.30, 0.46], [0.13, 0.46]],
  ]},
  Q: { w: 0.64, strokes: [
    [[0.32, 0.14], [0.15, 0.23], [0.10, 0.44], [0.16, 0.65], [0.33, 0.73], [0.50, 0.64], [0.54, 0.43], [0.47, 0.22], [0.31, 0.14]],
    [[0.36, 0.56], [0.56, 0.76]],
  ]},
  R: { w: 0.56, strokes: [
    [[0.13, 0.14], [0.12, 0.72]],
    [[0.13, 0.15], [0.36, 0.15], [0.47, 0.25], [0.44, 0.39], [0.28, 0.45], [0.13, 0.45], [0.32, 0.52], [0.50, 0.72]],
  ]},
  S: { w: 0.52, strokes: [
    [[0.46, 0.22], [0.36, 0.14], [0.20, 0.16], [0.12, 0.27], [0.19, 0.39], [0.39, 0.46], [0.47, 0.58], [0.39, 0.70], [0.20, 0.72], [0.10, 0.65]],
  ]},
  T: { w: 0.54, strokes: [
    [[0.07, 0.15], [0.49, 0.14]],
    [[0.28, 0.15], [0.27, 0.72]],
  ]},
  U: { w: 0.58, strokes: [
    [[0.12, 0.14], [0.12, 0.54], [0.19, 0.69], [0.32, 0.73], [0.45, 0.67], [0.50, 0.51], [0.50, 0.14]],
  ]},
  V: { w: 0.56, strokes: [
    [[0.09, 0.14], [0.29, 0.72], [0.50, 0.14]],
  ]},
  W: { w: 0.78, strokes: [
    [[0.08, 0.14], [0.21, 0.72], [0.39, 0.34], [0.56, 0.72], [0.71, 0.14]],
  ]},
  X: { w: 0.56, strokes: [
    [[0.10, 0.14], [0.48, 0.72]],
    [[0.48, 0.14], [0.10, 0.72]],
  ]},
  Y: { w: 0.54, strokes: [
    [[0.09, 0.14], [0.28, 0.46], [0.47, 0.14]],
    [[0.28, 0.46], [0.27, 0.72]],
  ]},
  Z: { w: 0.54, strokes: [
    [[0.10, 0.15], [0.46, 0.15], [0.10, 0.72], [0.47, 0.71]],
  ]},

  // Digits 0-9
  '0': { w: 0.54, strokes: [
    [[0.28, 0.15], [0.14, 0.25], [0.11, 0.46], [0.16, 0.66], [0.30, 0.73], [0.43, 0.63], [0.46, 0.41], [0.41, 0.22], [0.27, 0.15]],
  ]},
  '1': { w: 0.34, strokes: [
    [[0.10, 0.28], [0.21, 0.15], [0.20, 0.72]],
    [[0.10, 0.72], [0.30, 0.71]],
  ]},
  '2': { w: 0.52, strokes: [
    [[0.11, 0.28], [0.21, 0.16], [0.37, 0.16], [0.44, 0.27], [0.38, 0.42], [0.11, 0.72], [0.46, 0.71]],
  ]},
  '3': { w: 0.50, strokes: [
    [[0.11, 0.23], [0.24, 0.15], [0.39, 0.18], [0.42, 0.31], [0.26, 0.42], [0.42, 0.48], [0.44, 0.63], [0.31, 0.72], [0.12, 0.69]],
  ]},
  '4': { w: 0.54, strokes: [
    [[0.39, 0.72], [0.39, 0.15], [0.09, 0.53], [0.48, 0.52]],
  ]},
  '5': { w: 0.50, strokes: [
    [[0.43, 0.16], [0.14, 0.16], [0.13, 0.41], [0.30, 0.38], [0.44, 0.46], [0.44, 0.63], [0.30, 0.72], [0.12, 0.68]],
  ]},
  '6': { w: 0.50, strokes: [
    [[0.40, 0.17], [0.25, 0.18], [0.12, 0.36], [0.11, 0.58], [0.21, 0.72], [0.37, 0.71], [0.44, 0.58], [0.36, 0.44], [0.19, 0.45], [0.12, 0.54]],
  ]},
  '7': { w: 0.50, strokes: [
    [[0.09, 0.16], [0.45, 0.16], [0.20, 0.72]],
    [[0.16, 0.45], [0.41, 0.44]],
  ]},
  '8': { w: 0.50, strokes: [
    [[0.26, 0.42], [0.14, 0.33], [0.15, 0.20], [0.28, 0.14], [0.41, 0.21], [0.40, 0.33], [0.25, 0.42], [0.11, 0.54], [0.13, 0.68], [0.27, 0.73], [0.42, 0.67], [0.43, 0.53], [0.26, 0.42]],
  ]},
  '9': { w: 0.50, strokes: [
    [[0.41, 0.34], [0.33, 0.45], [0.18, 0.44], [0.11, 0.31], [0.18, 0.17], [0.34, 0.15], [0.43, 0.28], [0.42, 0.54], [0.32, 0.70], [0.16, 0.72]],
  ]},

  // Punctuation
  '.': { w: 0.20, strokes: [[[0.10, 0.69], [0.11, 0.71]]] },
  ',': { w: 0.22, strokes: [[[0.12, 0.67], [0.11, 0.75], [0.06, 0.83]]] },
  ';': { w: 0.24, strokes: [[[0.12, 0.44], [0.13, 0.46]], [[0.13, 0.66], [0.11, 0.75], [0.06, 0.83]]] },
  ':': { w: 0.22, strokes: [[[0.11, 0.44], [0.12, 0.46]], [[0.11, 0.68], [0.12, 0.70]]] },
  '!': { w: 0.24, strokes: [[[0.12, 0.16], [0.12, 0.56]], [[0.12, 0.69], [0.13, 0.71]]] },
  '¡': { w: 0.24, strokes: [[[0.12, 0.24], [0.13, 0.26]], [[0.12, 0.38], [0.12, 0.82]]] },
  '?': { w: 0.44, strokes: [[[0.10, 0.25], [0.21, 0.15], [0.35, 0.18], [0.38, 0.30], [0.28, 0.42], [0.22, 0.50], [0.22, 0.57]], [[0.22, 0.69], [0.23, 0.71]]] },
  '¿': { w: 0.44, strokes: [[[0.23, 0.24], [0.24, 0.26]], [[0.23, 0.37], [0.23, 0.46], [0.11, 0.57], [0.10, 0.73], [0.23, 0.83], [0.36, 0.77]]] },
  '-': { w: 0.36, strokes: [[[0.08, 0.49], [0.29, 0.48]]] },
  '–': { w: 0.48, strokes: [[[0.06, 0.49], [0.42, 0.48]]] },
  '—': { w: 0.62, strokes: [[[0.05, 0.49], [0.57, 0.48]]] },
  '_': { w: 0.52, strokes: [[[0.04, 0.78], [0.48, 0.77]]] },
  '(': { w: 0.30, strokes: [[[0.23, 0.14], [0.12, 0.34], [0.11, 0.56], [0.22, 0.79]]] },
  ')': { w: 0.30, strokes: [[[0.09, 0.14], [0.20, 0.34], [0.21, 0.56], [0.09, 0.79]]] },
  '[': { w: 0.30, strokes: [[[0.23, 0.14], [0.11, 0.14], [0.11, 0.78], [0.23, 0.78]]] },
  ']': { w: 0.30, strokes: [[[0.09, 0.14], [0.21, 0.14], [0.21, 0.78], [0.09, 0.78]]] },
  '"': { w: 0.32, strokes: [[[0.10, 0.18], [0.09, 0.32]], [[0.22, 0.18], [0.21, 0.32]]] },
  "'": { w: 0.20, strokes: [[[0.10, 0.18], [0.09, 0.32]]] },
  '/': { w: 0.38, strokes: [[[0.32, 0.14], [0.07, 0.76]]] },
  '+': { w: 0.44, strokes: [[[0.22, 0.32], [0.22, 0.66]], [[0.07, 0.49], [0.37, 0.49]]] },
  '=': { w: 0.46, strokes: [[[0.08, 0.42], [0.38, 0.41]], [[0.08, 0.56], [0.38, 0.55]]] },
  '*': { w: 0.42, strokes: [[[0.21, 0.24], [0.21, 0.50]], [[0.09, 0.31], [0.33, 0.43]], [[0.33, 0.31], [0.09, 0.43]]] },
  '#': { w: 0.56, strokes: [[[0.22, 0.18], [0.16, 0.70]], [[0.40, 0.18], [0.34, 0.70]], [[0.08, 0.36], [0.49, 0.35]], [[0.06, 0.54], [0.47, 0.53]]] },
  '@': { w: 0.68, strokes: [
    [[0.48, 0.41], [0.37, 0.34], [0.26, 0.39], [0.24, 0.53], [0.32, 0.60], [0.44, 0.55], [0.48, 0.41], [0.46, 0.56], [0.54, 0.58], [0.60, 0.46], [0.56, 0.28], [0.39, 0.18], [0.20, 0.24], [0.10, 0.44], [0.16, 0.66], [0.36, 0.75], [0.56, 0.69]],
  ]},
  '$': { w: 0.50, strokes: [
    [[0.41, 0.25], [0.29, 0.19], [0.15, 0.25], [0.17, 0.38], [0.38, 0.47], [0.41, 0.60], [0.26, 0.67], [0.12, 0.60]],
    [[0.27, 0.10], [0.25, 0.77]],
  ]},
  '%': { w: 0.62, strokes: [
    [[0.16, 0.20], [0.10, 0.27], [0.17, 0.34], [0.23, 0.27], [0.16, 0.20]],
    [[0.48, 0.18], [0.14, 0.71]],
    [[0.45, 0.55], [0.39, 0.62], [0.46, 0.69], [0.52, 0.62], [0.45, 0.55]],
  ]},
  '&': { w: 0.58, strokes: [
    [[0.47, 0.46], [0.31, 0.68], [0.15, 0.69], [0.11, 0.55], [0.28, 0.36], [0.36, 0.22], [0.26, 0.15], [0.17, 0.22], [0.21, 0.36], [0.49, 0.72]],
  ]},
  '<': { w: 0.44, strokes: [[[0.36, 0.28], [0.10, 0.49], [0.36, 0.69]]] },
  '>': { w: 0.44, strokes: [[[0.10, 0.28], [0.36, 0.49], [0.10, 0.69]]] },
  '{': { w: 0.34, strokes: [[[0.26, 0.14], [0.17, 0.20], [0.17, 0.40], [0.09, 0.46], [0.17, 0.52], [0.17, 0.72], [0.26, 0.78]]] },
  '}': { w: 0.34, strokes: [[[0.09, 0.14], [0.18, 0.20], [0.18, 0.40], [0.26, 0.46], [0.18, 0.52], [0.18, 0.72], [0.09, 0.78]]] },
};

function withAccent(baseChar: string, accent: Stroke): GlyphDef {
  const base = GLYPH_DEFS[baseChar];
  return {
    w: base.w,
    strokes: [...base.strokes, accent],
  };
}

// Spanish accented letters & ñ
GLYPH_DEFS['á'] = withAccent('a', [[0.23, 0.28], [0.37, 0.19]]);
GLYPH_DEFS['é'] = withAccent('e', [[0.21, 0.28], [0.35, 0.19]]);
GLYPH_DEFS['í'] = { w: 0.26, strokes: [[[0.12, 0.40], [0.11, 0.65], [0.15, 0.72]], [[0.08, 0.28], [0.22, 0.19]]] };
GLYPH_DEFS['ó'] = withAccent('o', [[0.22, 0.28], [0.36, 0.19]]);
GLYPH_DEFS['ú'] = withAccent('u', [[0.22, 0.28], [0.36, 0.19]]);
GLYPH_DEFS['ü'] = withAccent('u', [[0.18, 0.25], [0.19, 0.27]]);
GLYPH_DEFS['ü'].strokes.push([[0.34, 0.25], [0.35, 0.27]]);
GLYPH_DEFS['ñ'] = withAccent('n', [[0.12, 0.27], [0.22, 0.22], [0.33, 0.27], [0.43, 0.21]]);

GLYPH_DEFS['Á'] = withAccent('A', [[0.26, 0.09], [0.40, 0.02]]);
GLYPH_DEFS['É'] = withAccent('E', [[0.20, 0.09], [0.34, 0.02]]);
GLYPH_DEFS['Í'] = withAccent('I', [[0.12, 0.09], [0.26, 0.02]]);
GLYPH_DEFS['Ó'] = withAccent('O', [[0.26, 0.09], [0.40, 0.02]]);
GLYPH_DEFS['Ú'] = withAccent('U', [[0.26, 0.09], [0.40, 0.02]]);
GLYPH_DEFS['Ü'] = withAccent('U', [[0.21, 0.07], [0.22, 0.09]]);
GLYPH_DEFS['Ü'].strokes.push([[0.39, 0.07], [0.40, 0.09]]);
GLYPH_DEFS['Ñ'] = withAccent('N', [[0.14, 0.08], [0.25, 0.03], [0.36, 0.09], [0.47, 0.03]]);

/** Builds a smooth cursive-linked ligature from component character definitions */
function buildLigatureDef(combo: string): GlyphDef | null {
  const strokes: Stroke[] = [];
  let offsetX = 0;
  for (let i = 0; i < combo.length; i++) {
    const ch = combo[i];
    const def = GLYPH_DEFS[ch];
    if (!def) return null;
    for (const s of def.strokes) {
      strokes.push(s.map(([x, y]) => [x + offsetX, y]));
    }
    // Slight tighter kerning + subtle connecting stroke near baseline
    const nextDef = i < combo.length - 1 ? GLYPH_DEFS[combo[i + 1]] : null;
    if (nextDef) {
      const bridgeStart: Point = [offsetX + def.w * 0.78, 0.67];
      const bridgeMid: Point = [offsetX + def.w * 0.90, 0.70];
      const bridgeEnd: Point = [offsetX + def.w * 0.96, 0.56];
      strokes.push([bridgeStart, bridgeMid, bridgeEnd]);
      offsetX += def.w * 0.84;
    } else {
      offsetX += def.w;
    }
  }
  return { w: offsetX, strokes };
}

function drawSmoothStroke(
  ctx: CanvasRenderingContext2D,
  pts: Point[],
  scaleX: number,
  scaleY: number,
  padX: number,
  padY: number,
  baseWidth: number,
  rng: () => number
) {
  if (pts.length === 0) return;

  if (pts.length === 1) {
    ctx.beginPath();
    ctx.arc(padX + pts[0][0] * scaleX, padY + pts[0][1] * scaleY, baseWidth * 0.6, 0, Math.PI * 2);
    ctx.fill();
    return;
  }

  // Slight organic dot detection (e.g. dot on i, period)
  if (pts.length === 2) {
    const dx = (pts[1][0] - pts[0][0]) * scaleX;
    const dy = (pts[1][1] - pts[0][1]) * scaleY;
    if (Math.hypot(dx, dy) < 6) {
      ctx.beginPath();
      ctx.arc(
        padX + pts[0][0] * scaleX + (rng() - 0.5) * 1.2,
        padY + pts[0][1] * scaleY + (rng() - 0.5) * 1.2,
        baseWidth * 0.62,
        0,
        Math.PI * 2
      );
      ctx.fill();
      return;
    }
  }

  ctx.beginPath();
  ctx.moveTo(padX + pts[0][0] * scaleX, padY + pts[0][1] * scaleY);
  for (let i = 1; i < pts.length - 1; i++) {
    const xc = ((pts[i][0] + pts[i + 1][0]) / 2) * scaleX + padX;
    const yc = ((pts[i][1] + pts[i + 1][1]) / 2) * scaleY + padY;
    ctx.quadraticCurveTo(padX + pts[i][0] * scaleX, padY + pts[i][1] * scaleY, xc, yc);
  }
  const last = pts[pts.length - 1];
  ctx.lineTo(padX + last[0] * scaleX, padY + last[1] * scaleY);
  ctx.stroke();
}

function renderVariant(
  key: string,
  def: GlyphDef,
  variantIndex: number,
  strokeWeight = 1.0
): GlyphVariant {
  const rng = createSeededRng(hashString(`hwi-default:${key}:${variantIndex}`));
  // High internal resolution (256px) so scaling fontSize up never pixelates
  const cellHeight = 256;
  const resScale = cellHeight / 112;
  const padY = Math.round(8 * resScale);
  const padX = Math.round(12 * resScale);
  const innerHeight = cellHeight - padY * 2;
  const width = Math.max(64, Math.round(def.w * innerHeight + padX * 2));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = cellHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return {
      id: `def_${key}_${variantIndex}_w${strokeWeight.toFixed(1)}`,
      dataUrl: '',
      width,
      height: cellHeight,
      baselineRatio: BASELINE,
      createdAt: 0,
    };
  }

  const slant = (rng() - 0.45) * 0.14; // subtle natural forward/back lean
  const strokeWidth = Math.max(2.2, (3.2 + (rng() - 0.5) * 0.9) * resScale * strokeWeight);
  const scaleXMod = 1 + (rng() - 0.5) * 0.08;
  const scaleYMod = 1 + (rng() - 0.5) * 0.06;

  ctx.strokeStyle = '#000000';
  ctx.fillStyle = '#000000';
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (const stroke of def.strokes) {
    const jittered: Point[] = stroke.map(([x, y]) => {
      const dx = (rng() - 0.5) * 0.026;
      const dy = (rng() - 0.5) * 0.024;
      const slantedX = x + (BASELINE - y) * slant;
      return [slantedX * scaleXMod + dx, y * scaleYMod + dy];
    });
    drawSmoothStroke(ctx, jittered, innerHeight, innerHeight, padX, padY, strokeWidth, rng);
  }

  return {
    id: `def_${key}_${variantIndex}_w${strokeWeight.toFixed(1)}`,
    dataUrl: canvas.toDataURL('image/png'),
    width,
    height: cellHeight,
    baselineRatio: (padY + BASELINE * innerHeight) / cellHeight,
    createdAt: 0,
  };
}

const poolCache = new Map<string, GlyphStore>();

export const DEFAULT_POOL_VARIANTS_PER_GLYPH = 10;

export function getDefaultPool(strokeWeight = 1.0): GlyphStore {
  const clamped = Math.max(0.4, Math.min(2.2, Number(strokeWeight.toFixed(1))));
  const cacheKey = clamped.toFixed(1);
  const existing = poolCache.get(cacheKey);
  if (existing) return existing;

  const store: GlyphStore = {};

  for (const [char, def] of Object.entries(GLYPH_DEFS)) {
    store[char] = Array.from({ length: DEFAULT_POOL_VARIANTS_PER_GLYPH }, (_, idx) =>
      renderVariant(char, def, idx, clamped)
    );
  }

  const defaultLigatures = ['la', 'al', 'de', 'el', 'en', 'es', 'qu', 'ch'];
  for (const combo of defaultLigatures) {
    const def = buildLigatureDef(combo);
    if (def) {
      store[combo] = Array.from({ length: DEFAULT_POOL_VARIANTS_PER_GLYPH }, (_, idx) =>
        renderVariant(combo, def, idx, clamped)
      );
    }
  }

  if (poolCache.size > 12) {
    poolCache.clear();
  }
  poolCache.set(cacheKey, store);
  return store;
}

export function getSupportedDefaultChars(): string[] {
  return Object.keys(GLYPH_DEFS);
}

export const DEFAULT_CHAR_GROUPS = [
  {
    id: 'lower',
    label: 'Minúsculas (a–z)',
    chars: 'abcdefghijklmnopqrstuvwxyz'.split(''),
  },
  {
    id: 'upper',
    label: 'Mayúsculas (A–Z)',
    chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
  },
  {
    id: 'digits',
    label: 'Números (0–9)',
    chars: '0123456789'.split(''),
  },
  {
    id: 'spanish',
    label: 'Acentos y ñ',
    chars: 'áéíóúüñÁÉÍÓÚÜÑ¿¡'.split(''),
  },
  {
    id: 'punct',
    label: 'Puntuación y símbolos',
    chars: '.,;:!?-–—()[]{}"\'/@#$%&*+=<>_'.split(''),
  },
];
