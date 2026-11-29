import { promises as fs } from 'fs';
import * as path from 'path';
import * as vscode from 'vscode';
import { IconThemeDocument, IconThemeResolver, LanguageLookup, ThemeKind } from '../core/iconTheme';
import { parseJsonc } from '../core/jsonc';
import type { FontFaceView, IconView } from '../shared/protocol';

interface Loaded {
  key: string;
  resolver: IconThemeResolver | undefined;
  /** Directory of the contributing extension (webview resource root). */
  root: vscode.Uri | undefined;
}

/** Resolves icons from the user's active file icon theme for use inside webviews. */
export class IconThemeService implements vscode.Disposable {
  private loaded: Promise<Loaded> | undefined;
  private languages: LanguageLookup | undefined;
  private readonly subs: vscode.Disposable[];

  constructor() {
    this.subs = [
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (e.affectsConfiguration('workbench.iconTheme')) this.loaded = undefined;
      }),
      vscode.window.onDidChangeActiveColorTheme(() => (this.loaded = undefined)),
      vscode.extensions.onDidChange(() => {
        this.loaded = undefined;
        this.languages = undefined;
      }),
    ];
  }

  load(): Promise<Loaded> {
    this.loaded ??= this.doLoad().catch((err) => {
      console.warn('[intellij-search] could not load icon theme', err);
      return { key: 'none', resolver: undefined, root: undefined };
    });
    return this.loaded;
  }

  private async doLoad(): Promise<Loaded> {
    const themeId = vscode.workspace.getConfiguration('workbench').get<string | null>('iconTheme');
    const kind = themeKind();
    const key = `${themeId}:${kind}`;
    if (!themeId) return { key, resolver: undefined, root: undefined };
    for (const ext of vscode.extensions.all) {
      const themes: { id: string; path: string }[] = ext.packageJSON?.contributes?.iconThemes ?? [];
      const theme = themes.find((t) => t.id === themeId);
      if (!theme) continue;
      const file = path.join(ext.extensionPath, theme.path);
      const doc = parseJsonc<IconThemeDocument>(await fs.readFile(file, 'utf8'));
      return { key, resolver: new IconThemeResolver(doc, file, kind), root: ext.extensionUri };
    }
    return { key, resolver: undefined, root: undefined };
  }

  languageLookup(): LanguageLookup {
    if (!this.languages) {
      const lookup = new LanguageLookup();
      for (const ext of vscode.extensions.all) {
        const langs: { id: string; extensions?: string[]; filenames?: string[] }[] =
          ext.packageJSON?.contributes?.languages ?? [];
        for (const l of langs) lookup.add(l.id, l.extensions, l.filenames);
      }
      this.languages = lookup;
    }
    return this.languages;
  }

  async resourceRoots(): Promise<vscode.Uri[]> {
    const { root } = await this.load();
    return root ? [root] : [];
  }

  async fonts(webview: vscode.Webview): Promise<FontFaceView[]> {
    const { resolver } = await this.load();
    if (!resolver) return [];
    return resolver.fonts().map((f) => ({
      family: fontFamily(f.id),
      src: webview.asWebviewUri(vscode.Uri.file(f.path)).toString(),
      format: f.format,
      weight: f.weight,
      style: f.style,
    }));
  }

  /** Synchronous once `load()` has resolved. */
  iconFor(
    loaded: Loaded,
    webview: vscode.Webview,
    item: { name: string; isFolder: boolean; isRoot?: boolean },
  ): IconView {
    const fallback: IconView = { kind: 'codicon', name: item.isRoot ? 'root-folder' : item.isFolder ? 'folder' : 'file' };
    if (!loaded.resolver) return fallback;
    const languageId = item.isFolder ? undefined : this.languageLookup().languageFor(item.name);
    const icon = loaded.resolver.resolve({ ...item, languageId });
    if (!icon) return fallback;
    if (icon.kind === 'svg') return { kind: 'svg', src: webview.asWebviewUri(vscode.Uri.file(icon.path)).toString() };
    return { kind: 'font', char: icon.char, fontFamily: fontFamily(icon.fontId), color: icon.color, size: icon.size };
  }

  dispose(): void {
    for (const s of this.subs) s.dispose();
  }
}

function fontFamily(id: string): string {
  return `iconfont-${id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

export function themeKind(): ThemeKind {
  switch (vscode.window.activeColorTheme.kind) {
    case vscode.ColorThemeKind.Light:
      return 'light';
    case vscode.ColorThemeKind.HighContrast:
    case vscode.ColorThemeKind.HighContrastLight:
      return 'highContrast';
    default:
      return 'dark';
  }
}
