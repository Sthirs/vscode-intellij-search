import { describe, expect, it } from 'vitest';
import { loadColorTheme } from '../../src/core/themeLoader';

const files: Record<string, string> = {
  '/t/dark_modern.json': `{ // comment
    "name": "Dark Modern", "include": "./dark_plus.json",
    "colors": { "editor.background": "#1f1f1f" },
  }`,
  '/t/dark_plus.json': `{ "include": "./dark_vs.json", "tokenColors": [{ "scope": "keyword", "settings": { "foreground": "#c586c0" } }] }`,
  '/t/dark_vs.json': `{ "colors": { "editor.background": "#1e1e1e", "editor.foreground": "#d4d4d4" }, "tokenColors": "./tokens.json" }`,
  '/t/tokens.json': `{ "tokenColors": [{ "scope": "comment", "settings": { "foreground": "#6a9955" } }] }`,
  '/t/tm.json': `{ "tokenColors": "./x.tmTheme" }`,
};
const read = async (f: string) => {
  if (!(f in files)) throw new Error(`ENOENT ${f}`);
  return files[f];
};

describe('loadColorTheme', () => {
  it('follows includes; including theme wins', async () => {
    const t = await loadColorTheme('/t/dark_modern.json', read, 'dark');
    expect(t.name).toBe('Dark Modern');
    expect(t.type).toBe('dark');
    expect(t.colors).toEqual({ 'editor.background': '#1f1f1f', 'editor.foreground': '#d4d4d4' });
    expect(t.tokenColors.map((r) => r.scope)).toEqual(['comment', 'keyword']);
  });
  it('ignores tmTheme token colors', async () => {
    expect((await loadColorTheme('/t/tm.json', read, 'light')).tokenColors).toEqual([]);
  });
});
