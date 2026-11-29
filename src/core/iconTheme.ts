import * as path from 'path';

interface Associations {
  file?: string;
  folder?: string;
  folderExpanded?: string;
  rootFolder?: string;
  rootFolderExpanded?: string;
  fileExtensions?: Record<string, string>;
  fileNames?: Record<string, string>;
  folderNames?: Record<string, string>;
  rootFolderNames?: Record<string, string>;
  languageIds?: Record<string, string>;
}

export interface IconThemeDocument extends Associations {
  iconDefinitions?: Record<
    string,
    { iconPath?: string; fontCharacter?: string; fontColor?: string; fontSize?: string; fontId?: string }
  >;
  fonts?: { id: string; src: { path: string; format?: string }[]; weight?: string; style?: string; size?: string }[];
  light?: Associations;
  highContrast?: Associations;
}

export type ResolvedIcon =
  | { kind: 'svg'; path: string }
  | { kind: 'font'; char: string; fontId: string; color?: string; size?: string };

export interface ResolvedFont {
  id: string;
  path: string;
  format?: string;
  weight?: string;
  style?: string;
  size?: string;
}

export type ThemeKind = 'dark' | 'light' | 'highContrast';

export interface IconQuery {
  name: string;
  isFolder: boolean;
  isRoot?: boolean;
  /** Language id of the file, if known. */
  languageId?: string;
}

/** Lowercase keys so lookups are case-insensitive, like VS Code. */
function lower(map: Record<string, string> | undefined): Map<string, string> {
  const out = new Map<string, string>();
  for (const [k, v] of Object.entries(map ?? {})) out.set(k.toLowerCase(), v);
  return out;
}

interface CompiledAssociations {
  file?: string;
  folder?: string;
  rootFolder?: string;
  fileExtensions: Map<string, string>;
  fileNames: Map<string, string>;
  folderNames: Map<string, string>;
  rootFolderNames: Map<string, string>;
  languageIds: Map<string, string>;
}

function compile(a: Associations | undefined): CompiledAssociations {
  return {
    file: a?.file,
    folder: a?.folder,
    rootFolder: a?.rootFolder,
    fileExtensions: lower(a?.fileExtensions),
    fileNames: lower(a?.fileNames),
    folderNames: lower(a?.folderNames),
    rootFolderNames: lower(a?.rootFolderNames),
    languageIds: new Map(Object.entries(a?.languageIds ?? {})),
  };
}

/** Overlay (light / high contrast) entries win per key; each association map keeps its own precedence. */
function mergeAssociations(base: CompiledAssociations, overlay: CompiledAssociations): CompiledAssociations {
  const merge = (b: Map<string, string>, o: Map<string, string>) => new Map([...b, ...o]);
  return {
    file: overlay.file ?? base.file,
    folder: overlay.folder ?? base.folder,
    rootFolder: overlay.rootFolder ?? base.rootFolder,
    fileExtensions: merge(base.fileExtensions, overlay.fileExtensions),
    fileNames: merge(base.fileNames, overlay.fileNames),
    folderNames: merge(base.folderNames, overlay.folderNames),
    rootFolderNames: merge(base.rootFolderNames, overlay.rootFolderNames),
    languageIds: merge(base.languageIds, overlay.languageIds),
  };
}

/** Resolves file/folder icons from a VS Code file icon theme document. */
export class IconThemeResolver {
  private readonly base: CompiledAssociations;
  private readonly overlay: CompiledAssociations | undefined;
  /** Base associations with the overlay merged in, map by map. */
  private readonly effective: CompiledAssociations;

  constructor(
    private readonly doc: IconThemeDocument,
    /** Absolute path of the theme JSON file; icon paths are relative to it. */
    private readonly themeFile: string,
    kind: ThemeKind = 'dark',
  ) {
    this.base = compile(doc);
    const overlayDoc = kind === 'light' ? doc.light : kind === 'highContrast' ? doc.highContrast : undefined;
    this.overlay = overlayDoc ? compile(overlayDoc) : undefined;
    this.effective = this.overlay ? mergeAssociations(this.base, this.overlay) : this.base;
  }

  fonts(): ResolvedFont[] {
    const dir = path.dirname(this.themeFile);
    return (this.doc.fonts ?? [])
      .filter((f) => f.src?.length)
      .map((f) => ({
        id: f.id,
        // Font paths come from the installed icon theme's own JSON, relative to it.
        // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
        path: path.resolve(dir, f.src[0].path),
        format: f.src[0].format,
        weight: f.weight,
        style: f.style,
        size: f.size,
      }));
  }

  iconIdFor(q: IconQuery): string | undefined {
    // File names beat extensions beat language ids, whichever variant (base or overlay) defines them.
    const id = this.lookup(this.effective, q);
    if (id) return id;
    // Defaults: overlay default first, then base default.
    const pick = (a: CompiledAssociations | undefined): string | undefined =>
      !a ? undefined : q.isFolder ? (q.isRoot ? a.rootFolder ?? a.folder : a.folder) : a.file;
    return pick(this.overlay) ?? pick(this.base);
  }

  resolve(q: IconQuery): ResolvedIcon | undefined {
    const id = this.iconIdFor(q);
    if (!id) return undefined;
    return this.definition(id);
  }

  definition(id: string): ResolvedIcon | undefined {
    const def = this.doc.iconDefinitions?.[id];
    if (!def) return undefined;
    // Icon paths come from the installed icon theme's own JSON, relative to it.
    // nosemgrep: javascript.lang.security.audit.path-traversal.path-join-resolve-traversal.path-join-resolve-traversal
    if (def.iconPath) return { kind: 'svg', path: path.resolve(path.dirname(this.themeFile), def.iconPath) };
    if (def.fontCharacter) {
      const fontId = def.fontId ?? this.doc.fonts?.[0]?.id ?? '';
      const font = this.doc.fonts?.find((f) => f.id === fontId);
      return {
        kind: 'font',
        char: decodeFontCharacter(def.fontCharacter),
        fontId,
        color: def.fontColor,
        // The font's own size is the default for icons that don't set one.
        size: def.fontSize ?? font?.size,
      };
    }
    return undefined;
  }

  private lookup(a: CompiledAssociations, q: IconQuery): string | undefined {
    const name = q.name.toLowerCase();
    if (q.isFolder) {
      if (q.isRoot) return a.rootFolderNames.get(name) ?? undefined;
      return a.folderNames.get(name);
    }
    const byName = a.fileNames.get(name);
    if (byName) return byName;
    for (const ext of extensionCandidates(name)) {
      const byExt = a.fileExtensions.get(ext);
      if (byExt) return byExt;
    }
    if (q.languageId) return a.languageIds.get(q.languageId);
    return undefined;
  }
}

/** "a.test.spec.ts" → ["test.spec.ts", "spec.ts", "ts"]. */
export function extensionCandidates(name: string): string[] {
  const out: string[] = [];
  let i = name.indexOf('.', 1);
  while (i !== -1 && i < name.length - 1) {
    out.push(name.slice(i + 1));
    i = name.indexOf('.', i + 1);
  }
  return out;
}

/** Theme files write font characters like "\\E001" (escaped) or the literal character. */
export function decodeFontCharacter(value: string): string {
  const m = /^\\([0-9a-fA-F]{1,6})$/.exec(value);
  if (m) return String.fromCodePoint(parseInt(m[1], 16));
  return value;
}

/** Map a file name to a language id using `contributes.languages` style data. */
export class LanguageLookup {
  private readonly byExt = new Map<string, string>();
  private readonly byName = new Map<string, string>();

  add(languageId: string, extensions: string[] = [], filenames: string[] = []): void {
    for (const e of extensions) {
      const key = e.toLowerCase().replace(/^\./, '');
      if (!this.byExt.has(key)) this.byExt.set(key, languageId);
    }
    for (const f of filenames) if (!this.byName.has(f.toLowerCase())) this.byName.set(f.toLowerCase(), languageId);
  }

  languageFor(fileName: string): string | undefined {
    const name = fileName.toLowerCase();
    const byName = this.byName.get(name);
    if (byName) return byName;
    for (const ext of extensionCandidates(name)) {
      const id = this.byExt.get(ext);
      if (id) return id;
    }
    return undefined;
  }
}
