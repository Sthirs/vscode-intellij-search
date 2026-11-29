import { promises as fs } from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import type { HighlighterCore, ThemeRegistrationAny } from 'shiki/core';
import { extensionCandidates } from '../core/iconTheme';
import { loadColorTheme } from '../core/themeLoader';
import type { Token } from '../shared/protocol';

const MAX_FILE_BYTES = 2 * 1024 * 1024;
/** Lines tokenized before/after the focus line. */
const CONTEXT_LINES = 400;
const CACHE_SIZE = 30;

export interface HighlightedWindow {
  startLine: number;
  lines: Token[][];
  foreground?: string;
  background?: string;
}

const LANGUAGE_ID_TO_SHIKI: Record<string, string> = {
  typescriptreact: 'tsx',
  javascriptreact: 'jsx',
  shellscript: 'shellscript',
  dockerfile: 'docker',
  'git-commit': 'git-commit',
  ignore: 'ignore',
  jsonc: 'jsonc',
  helm: 'yaml',
};

const FILENAME_TO_SHIKI: Record<string, string> = {
  dockerfile: 'docker',
  makefile: 'make',
  '.gitignore': 'ignore',
  '.dockerignore': 'ignore',
  '.bashrc': 'shellscript',
  '.zshrc': 'shellscript',
  jenkinsfile: 'groovy',
};

/** Syntax highlighting for the Find in Files preview, using shiki + the active VS Code color theme. */
export class PreviewHighlighter implements vscode.Disposable {
  private highlighter: Promise<{ hl: HighlighterCore; theme: string; fg?: string; bg?: string }> | undefined;
  private readonly cache = new Map<string, HighlightedWindow>();
  /** Bumped on every colour theme change; results computed for an older theme are not cached. */
  private themeGeneration = 0;
  private langInfo: Map<string, string> | undefined;
  private readonly sub: vscode.Disposable;

  constructor(private readonly languageFor: (fileName: string) => string | undefined) {
    this.sub = vscode.window.onDidChangeActiveColorTheme(() => {
      this.highlighter = undefined;
      this.themeGeneration++;
      this.cache.clear();
    });
  }

  async highlight(file: string, focusLine: number): Promise<HighlightedWindow> {
    const generation = this.themeGeneration;
    const { text, version } = await readText(file);
    const lines = text.split(/\r?\n/);
    const start = Math.max(0, focusLine - 1 - CONTEXT_LINES);
    const end = Math.min(lines.length, focusLine + CONTEXT_LINES);
    const key = `${file}:${version}:${start}:${end}`;
    const hit = this.cache.get(key);
    if (hit) return hit;

    const window = lines.slice(start, end);
    let result: HighlightedWindow;
    try {
      const { hl, theme, fg, bg } = await this.getHighlighter();
      const lang = await this.ensureLanguage(hl, file);
      const tokens = hl.codeToTokensBase(window.join('\n'), { lang: lang ?? 'text', theme });
      result = {
        startLine: start + 1,
        lines: tokens.map((line) =>
          line.map((t) => {
            const tok: Token = { t: t.content };
            if (t.color) tok.c = t.color;
            if (t.fontStyle && t.fontStyle > 0) tok.s = t.fontStyle;
            return tok;
          }),
        ),
        foreground: fg,
        background: bg,
      };
    } catch (err) {
      console.warn('[intellij-search] highlighting failed', err);
      result = { startLine: start + 1, lines: window.map((l) => [{ t: l }]) };
    }
    if (generation !== this.themeGeneration) return result;
    this.cache.set(key, result);
    if (this.cache.size > CACHE_SIZE) this.cache.delete(this.cache.keys().next().value!);
    return result;
  }

  private getHighlighter() {
    this.highlighter ??= (async () => {
      const [{ createHighlighterCore }, { createJavaScriptRegexEngine }] = await Promise.all([
        import('shiki/core'),
        import('shiki/engine/javascript'),
      ]);
      const theme = await loadActiveTheme();
      const hl = await createHighlighterCore({
        themes: [theme],
        langs: [],
        engine: createJavaScriptRegexEngine({ forgiving: true }),
      });
      const name = (theme as { name?: string }).name ?? 'active';
      const resolved = hl.getTheme(name);
      return { hl, theme: name, fg: resolved.fg, bg: resolved.bg };
    })();
    return this.highlighter;
  }

  private async ensureLanguage(hl: HighlighterCore, file: string): Promise<string | undefined> {
    const lang = await this.shikiLanguage(file);
    if (!lang) return undefined;
    if (!hl.getLoadedLanguages().includes(lang)) {
      const { bundledLanguages } = await import('shiki/langs');
      const loader = (bundledLanguages as Record<string, () => Promise<unknown>>)[lang];
      if (!loader) return undefined;
      await hl.loadLanguage(loader as never);
    }
    return lang;
  }

  private async shikiLanguage(file: string): Promise<string | undefined> {
    if (!this.langInfo) {
      const { bundledLanguagesInfo } = await import('shiki/langs');
      const map = new Map<string, string>();
      for (const info of bundledLanguagesInfo) {
        map.set(info.id, info.id);
        for (const alias of info.aliases ?? []) if (!map.has(alias)) map.set(alias, info.id);
      }
      this.langInfo = map;
    }
    const name = path.basename(file).toLowerCase();
    const byName = FILENAME_TO_SHIKI[name];
    if (byName && this.langInfo.has(byName)) return this.langInfo.get(byName);
    for (const ext of extensionCandidates(name)) {
      const id = this.langInfo.get(ext);
      if (id) return id;
    }
    const languageId = this.languageFor(name);
    if (languageId) return this.langInfo.get(LANGUAGE_ID_TO_SHIKI[languageId] ?? languageId);
    return undefined;
  }

  dispose(): void {
    this.sub.dispose();
  }
}

async function readText(file: string): Promise<{ text: string; version: string }> {
  const open = vscode.workspace.textDocuments.find((d) => d.uri.scheme === 'file' && d.uri.fsPath === file);
  if (open) return { text: open.getText(), version: `doc${open.version}` };
  // One handle for both stat and read, so the size and mtime describe the bytes we read.
  const handle = await fs.open(file, 'r');
  try {
    const stat = await handle.stat();
    const size = Math.min(stat.size, MAX_FILE_BYTES);
    const buf = Buffer.alloc(size);
    // A read may return fewer bytes than asked without being at EOF (e.g. network file systems).
    let offset = 0;
    while (offset < size) {
      const { bytesRead } = await handle.read(buf, offset, size - offset, offset);
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    return { text: buf.subarray(0, offset).toString('utf8'), version: `${stat.mtimeMs}` };
  } finally {
    await handle.close();
  }
}

/** The active VS Code color theme as a shiki theme, or dark-plus / light-plus. */
async function loadActiveTheme(): Promise<ThemeRegistrationAny> {
  const kind = vscode.window.activeColorTheme.kind;
  const isLight = kind === vscode.ColorThemeKind.Light || kind === vscode.ColorThemeKind.HighContrastLight;
  try {
    const setting = vscode.workspace.getConfiguration('workbench').get<string>('colorTheme');
    for (const ext of vscode.extensions.all) {
      const themes: { id?: string; label?: string; path: string }[] = ext.packageJSON?.contributes?.themes ?? [];
      const t = themes.find((x) => (x.id ?? x.label) === setting || x.label === setting);
      if (!t) continue;
      const loaded = await loadColorTheme(
        path.join(ext.extensionPath, t.path),
        (f) => fs.readFile(f, 'utf8'),
        isLight ? 'light' : 'dark',
      );
      if (loaded.tokenColors.length) {
        return { ...loaded, name: 'vscode-active', settings: loaded.tokenColors } as unknown as ThemeRegistrationAny;
      }
    }
  } catch (err) {
    console.warn('[intellij-search] could not load color theme', err);
  }
  const { bundledThemes } = await import('shiki/themes');
  const mod = await bundledThemes[isLight ? 'light-plus' : 'dark-plus']();
  return mod.default;
}
