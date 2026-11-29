import * as path from 'path';
import { parseJsonc } from './jsonc';

export interface TokenColorRule {
  name?: string;
  scope?: string | string[];
  settings: { foreground?: string; background?: string; fontStyle?: string };
}

export interface LoadedTheme {
  name: string;
  type: 'dark' | 'light';
  colors: Record<string, string>;
  tokenColors: TokenColorRule[];
}

interface ThemeFile {
  name?: string;
  type?: string;
  include?: string;
  colors?: Record<string, string>;
  tokenColors?: TokenColorRule[] | string;
}

export type ReadFile = (file: string) => Promise<string>;

/**
 * Load a VS Code color theme JSON, following `include` chains.
 * Included themes are applied first so the including theme overrides them.
 * `tokenColors` pointing to a JSON file are followed; `.tmTheme` files are ignored.
 */
export async function loadColorTheme(file: string, readFile: ReadFile, kind: 'dark' | 'light', depth = 0): Promise<LoadedTheme> {
  if (depth > 10) throw new Error('Theme include depth exceeded');
  const doc = parseJsonc<ThemeFile>(await readFile(file));
  let base: LoadedTheme = { name: doc.name ?? path.basename(file), type: kind, colors: {}, tokenColors: [] };
  if (doc.include) {
    // `include` comes from an installed color theme's JSON, relative to it.
    // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
    base = await loadColorTheme(path.resolve(path.dirname(file), doc.include), readFile, kind, depth + 1);
  }
  let tokenColors: TokenColorRule[] = [];
  if (typeof doc.tokenColors === 'string') {
    // `tokenColors` comes from an installed color theme's JSON, relative to it.
    // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
    const target = path.resolve(path.dirname(file), doc.tokenColors);
    if (target.toLowerCase().endsWith('.json')) {
      const sub = parseJsonc<ThemeFile>(await readFile(target));
      if (Array.isArray(sub.tokenColors)) tokenColors = sub.tokenColors;
    }
  } else if (Array.isArray(doc.tokenColors)) {
    tokenColors = doc.tokenColors;
  }
  return {
    name: doc.name ?? base.name,
    type: kind,
    colors: { ...base.colors, ...(doc.colors ?? {}) },
    tokenColors: [...base.tokenColors, ...tokenColors],
  };
}
