import {
  GlyphStore,
  GlyphVariant,
  LayoutToken,
  RenderSettings,
  TokenizeResult,
} from '../types/handwriting';
import { rngAt } from './prng';

function pickVariant(
  variants: GlyphVariant[],
  seed: number,
  lineIdx: number,
  charIdx: number
): GlyphVariant {
  if (variants.length === 1) return variants[0];
  const r = rngAt(seed, lineIdx, charIdx, 17);
  const idx = Math.floor(r * variants.length) % variants.length;
  return variants[idx];
}

export function tokenizeText(
  text: string,
  userGlyphs: GlyphStore,
  defaultPool: GlyphStore,
  enabledCombinations: string[],
  settings: RenderSettings
): TokenizeResult {
  const tokens: LayoutToken[] = [];
  const missingSet = new Set<string>();

  // Prepare candidate combinations sorted by length descending (longest match first)
  const comboCandidates = enabledCombinations
    .map((c) => c.trim())
    .filter((c) => c.length >= 2)
    .filter((c) => {
      const hasUser = (userGlyphs[c]?.length ?? 0) > 0;
      const hasDefault = settings.useDefaultPool && (defaultPool[c]?.length ?? 0) > 0;
      return hasUser || hasDefault;
    })
    .sort((a, b) => b.length - a.length);

  let totalGlyphs = 0;
  let userGlyphsCount = 0;
  let defaultGlyphsCount = 0;
  let missingCount = 0;
  let combinationsApplied = 0;
  let combinationOpportunities = 0;

  const lines = text.replace(/\r\n/g, '\n').split('\n');

  for (let lineIdx = 0; lineIdx < lines.length; lineIdx++) {
    const line = lines[lineIdx];
    let i = 0;

    while (i < line.length) {
      const ch = line[i];

      if (ch === ' ' || ch === '\t') {
        tokens.push({
          kind: 'space',
          text: ch === '\t' ? '    ' : ' ',
          sourceLine: lineIdx,
          sourceIndex: i,
        });
        i += 1;
        continue;
      }

      // Check for matching multi-character combinations
      let matchedCombo: string | null = null;
      for (const combo of comboCandidates) {
        if (i + combo.length <= line.length && line.slice(i, i + combo.length) === combo) {
          matchedCombo = combo;
          break;
        }
      }

      if (matchedCombo) {
        combinationOpportunities += 1;
        const probRoll = rngAt(settings.seed, lineIdx, i, 91);
        if (probRoll < settings.ligatureProbability) {
          const userVars = userGlyphs[matchedCombo];
          const hasUser = userVars && userVars.length > 0;
          const variants = hasUser ? userVars : defaultPool[matchedCombo];
          if (variants && variants.length > 0) {
            const variant = pickVariant(variants, settings.seed, lineIdx, i);
            tokens.push({
              kind: 'glyph',
              text: matchedCombo,
              source: hasUser ? 'user' : 'default',
              variant,
              isCombination: true,
              sourceLine: lineIdx,
              sourceIndex: i,
            });
            totalGlyphs += 1;
            combinationsApplied += 1;
            if (hasUser) userGlyphsCount += 1;
            else defaultGlyphsCount += 1;
            i += matchedCombo.length;
            continue;
          }
        }
      }

      // Fallback to single character
      const userVars = userGlyphs[ch];
      if (userVars && userVars.length > 0) {
        const variant = pickVariant(userVars, settings.seed, lineIdx, i);
        tokens.push({
          kind: 'glyph',
          text: ch,
          source: 'user',
          variant,
          sourceLine: lineIdx,
          sourceIndex: i,
        });
        totalGlyphs += 1;
        userGlyphsCount += 1;
      } else if (settings.useDefaultPool && defaultPool[ch] && defaultPool[ch].length > 0) {
        const variant = pickVariant(defaultPool[ch], settings.seed, lineIdx, i);
        tokens.push({
          kind: 'glyph',
          text: ch,
          source: 'default',
          variant,
          sourceLine: lineIdx,
          sourceIndex: i,
        });
        totalGlyphs += 1;
        defaultGlyphsCount += 1;
      } else {
        missingSet.add(ch);
        missingCount += 1;
        tokens.push({
          kind: 'missing',
          text: ch,
          sourceLine: lineIdx,
          sourceIndex: i,
        });
      }

      i += 1;
    }

    if (lineIdx < lines.length - 1) {
      tokens.push({
        kind: 'newline',
        text: '\n',
        sourceLine: lineIdx,
        sourceIndex: line.length,
      });
    }
  }

  return {
    tokens,
    missingChars: Array.from(missingSet),
    stats: {
      totalGlyphs,
      userGlyphs: userGlyphsCount,
      defaultGlyphs: defaultGlyphsCount,
      missingCount,
      combinationsApplied,
      combinationOpportunities,
    },
  };
}
