import {
  DEFAULT_COMBINATIONS,
  DEFAULT_RENDER_SETTINGS,
  GlyphPackFile,
  GlyphStore,
  GlyphVariant,
  RenderSettings,
  ThemeMode,
} from '../types/handwriting';

const DB_NAME = 'HandWriterInatorDB';
const DB_VERSION = 1;
const STORE_GLYPHS = 'glyphs';
const STORE_META = 'meta';

const SETTINGS_KEY = 'hwi_settings_v1';
const THEME_KEY = 'hwi_theme_v1';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_GLYPHS)) {
        db.createObjectStore(STORE_GLYPHS);
      }
      if (!db.objectStoreNames.contains(STORE_META)) {
        db.createObjectStore(STORE_META);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function loadGlyphStore(): Promise<GlyphStore> {
  try {
    const db = await openDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_GLYPHS, 'readonly');
      const store = tx.objectStore(STORE_GLYPHS);
      const req = store.openCursor();
      const result: GlyphStore = {};
      req.onsuccess = () => {
        const cursor = req.result;
        if (cursor) {
          const key = String(cursor.key);
          const value = cursor.value as GlyphVariant[];
          if (Array.isArray(value) && value.length > 0) {
            result[key] = value;
          }
          cursor.continue();
        } else {
          resolve(result);
        }
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return {};
  }
}

export async function saveGlyphKey(key: string, variants: GlyphVariant[]): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_GLYPHS, 'readwrite');
    const store = tx.objectStore(STORE_GLYPHS);
    if (variants.length === 0) {
      store.delete(key);
    } else {
      store.put(variants, key);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function saveGlyphStoreBulk(entries: GlyphStore): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_GLYPHS, 'readwrite');
    const store = tx.objectStore(STORE_GLYPHS);
    for (const [key, variants] of Object.entries(entries)) {
      if (variants.length === 0) {
        store.delete(key);
      } else {
        store.put(variants, key);
      }
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearGlyphStore(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_GLYPHS, 'readwrite');
    tx.objectStore(STORE_GLYPHS).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadCombinations(): Promise<string[]> {
  try {
    const db = await openDb();
    const saved = await new Promise<string[] | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get('combinations');
      req.onsuccess = () => resolve(req.result as string[] | undefined);
      req.onerror = () => reject(req.error);
    });
    if (Array.isArray(saved) && saved.length > 0) {
      return saved;
    }
  } catch {
    // Fallback to defaults
  }
  return [...DEFAULT_COMBINATIONS];
}

export async function saveCombinations(combinations: string[]): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_META, 'readwrite');
    tx.objectStore(STORE_META).put(combinations, 'combinations');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export function loadSettings(): RenderSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_RENDER_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<RenderSettings>;
    return { ...DEFAULT_RENDER_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_RENDER_SETTINGS };
  }
}

export function saveSettings(settings: RenderSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadTheme(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === 'dark' || saved === 'light') return saved;
  } catch {
    // ignore
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_KEY, theme);
  } catch {
    // ignore
  }
}

export function exportPackAsJson(
  glyphs: GlyphStore,
  combinations: string[],
  name = 'mi-letra-handwriter'
): void {
  const payload: GlyphPackFile = {
    format: 'handwriter-inator-pack',
    version: 1,
    name,
    exportedAt: new Date().toISOString(),
    recommendedVariants: 10,
    glyphs,
    combinations,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name}.hwi.json`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function parsePackFile(file: File): Promise<{
  glyphs: GlyphStore;
  combinations: string[];
  name: string;
}> {
  const text = await file.text();
  const data = JSON.parse(text) as Partial<GlyphPackFile>;
  if (!data || data.format !== 'handwriter-inator-pack' || typeof data.glyphs !== 'object') {
    throw new Error('El archivo no tiene el formato válido de HandWriter-inator (.hwi.json).');
  }
  const cleanGlyphs: GlyphStore = {};
  for (const [k, list] of Object.entries(data.glyphs)) {
    if (Array.isArray(list) && list.length > 0) {
      cleanGlyphs[k] = list.filter(
        (v) => v && typeof v.dataUrl === 'string' && typeof v.width === 'number' && typeof v.height === 'number'
      );
    }
  }
  const combos = Array.isArray(data.combinations)
    ? data.combinations.filter((c) => typeof c === 'string' && c.length >= 2)
    : [];
  return {
    glyphs: cleanGlyphs,
    combinations: combos,
    name: typeof data.name === 'string' ? data.name : 'paquete-importado',
  };
}
