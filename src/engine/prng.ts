/**
 * Mulberry32 deterministic PRNG.
 * Produces uniform floats in [0, 1).
 */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Combines seed + line + char index into a well-distributed 32-bit unsigned hash.
 * Using coordinate-based hashing keeps earlier lines stable while typing in real time.
 */
export function hashCoords(seed: number, a: number, b: number, salt = 0): number {
  let h = (seed ^ 0x9e3779b9) >>> 0;
  h = Math.imul(h ^ (a + 0x85ebca6b), 0xc2b2ae35) >>> 0;
  h = Math.imul(h ^ (b + 0x27d4eb2f), 0x165667b1) >>> 0;
  h = Math.imul(h ^ (salt + 0x9e3779b1), 0x85ebca6b) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
}

export function rngAt(seed: number, a: number, b: number, salt = 0): number {
  const h = hashCoords(seed, a, b, salt);
  return h / 4294967296;
}

/** Signed random float in [-1, 1] from coordinates */
export function signedRngAt(seed: number, a: number, b: number, salt = 0): number {
  return rngAt(seed, a, b, salt) * 2 - 1;
}

/** Stable string hash for generating consistent default pool variations */
export function hashString(str: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}
