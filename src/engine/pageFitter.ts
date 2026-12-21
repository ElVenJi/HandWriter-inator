import { GlyphStore, RenderSettings } from '../types/handwriting';
import { tokenizeText } from './tokenizer';
import { layoutPages } from './pageRenderer';

export interface FitResult {
  patch: Partial<RenderSettings>;
  achievedPages: number;
  exactMatch: boolean;
}

/**
 * Automatically tunes typography (fontSize, and if needed lineHeight / margins)
 * so the rendered handwritten document matches the source file's page count
 * as closely as possible while maximizing readability.
 */
export function fitSettingsToPageCount(
  text: string,
  userGlyphs: GlyphStore,
  defaultPool: GlyphStore,
  combinations: string[],
  currentSettings: RenderSettings,
  targetPages: number
): FitResult {
  const goal = Math.max(1, Math.round(targetPages));
  const tokenized = tokenizeText(text, userGlyphs, defaultPool, combinations, currentSettings);

  const countPages = (candidate: RenderSettings) =>
    layoutPages(tokenized.tokens, candidate).length;

  // Binary search helper for largest fontSize that produces <= goal pages
  const searchFontSize = (
    base: RenderSettings,
    minFont: number,
    maxFont: number,
    iterations = 10
  ): { fontSize: number; pages: number } => {
    let lo = minFont;
    let hi = maxFont;
    let bestFont = minFont;
    let bestPages = countPages({ ...base, fontSize: minFont });

    for (let i = 0; i < iterations; i++) {
      const mid = Math.round((lo + hi) / 2);
      const p = countPages({ ...base, fontSize: mid });
      if (p <= goal) {
        bestFont = mid;
        bestPages = p;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
      if (lo > hi) break;
    }

    // If even minFont exceeds goal, return minFont
    if (bestPages > goal) {
      return { fontSize: minFont, pages: bestPages };
    }
    return { fontSize: bestFont, pages: bestPages };
  };

  // Phase 1: Keep current lineHeight & margins, search fontSize in [14..60]
  const baseLineHeight = currentSettings.lineHeight;
  const phase1 = searchFontSize(currentSettings, 14, 60, 10);

  if (phase1.pages === goal) {
    return {
      patch: { fontSize: phase1.fontSize },
      achievedPages: phase1.pages,
      exactMatch: true,
    };
  }

  // Phase 2: Document has too many pages even at small font -> tighten lineHeight & margins
  if (phase1.pages > goal) {
    const tightConfigs: Partial<RenderSettings>[] = [
      { lineHeight: 1.32, marginTop: 52, marginBottom: 44, marginLeft: 48, marginRight: 40 },
      { lineHeight: 1.2, marginTop: 38, marginBottom: 34, marginLeft: 36, marginRight: 32, letterSpacing: 0.4 },
    ];
    for (const cfg of tightConfigs) {
      const candidate = { ...currentSettings, ...cfg };
      const res = searchFontSize(candidate, 12, 48, 10);
      if (res.pages <= goal) {
        return {
          patch: { ...cfg, fontSize: res.fontSize },
          achievedPages: res.pages,
          exactMatch: res.pages === goal,
        };
      }
    }
    return {
      patch: {
        ...tightConfigs[tightConfigs.length - 1],
        fontSize: 12,
      },
      achievedPages: countPages({ ...currentSettings, ...tightConfigs[tightConfigs.length - 1], fontSize: 12 }),
      exactMatch: false,
    };
  }

  // Phase 3: Document fits in fewer pages than goal even at fontSize 60 -> gently increase lineHeight / margins
  if (phase1.pages < goal) {
    const roomyConfigs: Partial<RenderSettings>[] = [
      { lineHeight: Math.min(2.2, Number((baseLineHeight + 0.35).toFixed(2))) },
      { lineHeight: 2.35, marginTop: 96, marginBottom: 88, marginLeft: 82, marginRight: 72 },
    ];
    for (const cfg of roomyConfigs) {
      const candidate = { ...currentSettings, ...cfg };
      const res = searchFontSize(candidate, 24, 68, 10);
      if (res.pages === goal) {
        return {
          patch: { ...cfg, fontSize: res.fontSize },
          achievedPages: res.pages,
          exactMatch: true,
        };
      }
    }
  }

  return {
    patch: { fontSize: phase1.fontSize },
    achievedPages: phase1.pages,
    exactMatch: phase1.pages === goal,
  };
}
