import { describe, expect, it } from 'vitest';
import { IconThemeResolver, LanguageLookup, decodeFontCharacter, extensionCandidates } from '../../src/core/iconTheme';

// Seti-style: font glyphs.
const fontTheme = {
  fonts: [{ id: 'seti', src: [{ path: './seti.woff', format: 'woff' }], weight: 'normal', style: 'normal', size: '150%' }],
  iconDefinitions: {
    _default: { fontCharacter: '\\E023', fontColor: '#d4d7d6' },
    _yaml: { fontCharacter: '\\E07A', fontColor: '#a074c4' },
    _yaml_light: { fontCharacter: '\\E07A', fontColor: '#7d5a9c' },
    _md: { fontCharacter: '\\E05E' },
  },
  file: '_default',
  fileExtensions: { yml: '_yaml', YAML: '_yaml' },
  languageIds: { markdown: '_md' },
  light: { file: '_default', fileExtensions: { yaml: '_yaml_light' } },
};

// Material-style: SVGs, folder icons.
const svgTheme = {
  iconDefinitions: {
    file: { iconPath: './icons/file.svg' },
    folder: { iconPath: './icons/folder.svg' },
    'folder-src': { iconPath: './icons/folder-src.svg' },
    root: { iconPath: './icons/root.svg' },
    ts: { iconPath: './icons/ts.svg' },
    test: { iconPath: './icons/test.svg' },
    docker: { iconPath: './icons/docker.svg' },
  },
  file: 'file',
  folder: 'folder',
  rootFolder: 'root',
  folderNames: { src: 'folder-src' },
  fileExtensions: { ts: 'ts', 'test.ts': 'test' },
  fileNames: { dockerfile: 'docker' },
};

describe('IconThemeResolver (font theme)', () => {
  const r = new IconThemeResolver(fontTheme, '/ext/seti/icons/vs-seti-icon-theme.json');

  it('resolves fonts relative to the theme file', () => {
    expect(r.fonts()).toEqual([
      { id: 'seti', path: '/ext/seti/icons/seti.woff', format: 'woff', weight: 'normal', style: 'normal', size: '150%' },
    ]);
  });

  it('resolves by extension case-insensitively', () => {
    expect(r.resolve({ name: 'pvc.yaml', isFolder: false })).toEqual({
      kind: 'font', char: '\uE07A', fontId: 'seti', color: '#a074c4', size: '150%',
    });
    expect(r.iconIdFor({ name: 'A.YML', isFolder: false })).toBe('_yaml');
  });

  it('falls back to language ids, then the default', () => {
    expect(r.iconIdFor({ name: 'README', isFolder: false, languageId: 'markdown' })).toBe('_md');
    expect(r.iconIdFor({ name: 'unknown.zzz', isFolder: false })).toBe('_default');
  });

  it('applies light overrides', () => {
    const light = new IconThemeResolver(fontTheme, '/t.json', 'light');
    expect(light.iconIdFor({ name: 'x.yaml', isFolder: false })).toBe('_yaml_light');
    expect(light.iconIdFor({ name: 'x.yml', isFolder: false })).toBe('_yaml');
  });

  it('keeps base file-name matches above overlay extension matches', () => {
    const theme = { ...fontTheme, fileNames: { 'special.yaml': '_md' } };
    const light = new IconThemeResolver(theme, '/t.json', 'light');
    expect(light.iconIdFor({ name: 'special.yaml', isFolder: false })).toBe('_md');
    expect(light.iconIdFor({ name: 'other.yaml', isFolder: false })).toBe('_yaml_light');
  });

  it('lets an explicit icon fontSize override the font size', () => {
    const theme = { ...fontTheme, iconDefinitions: { ...fontTheme.iconDefinitions, _big: { fontCharacter: 'x', fontSize: '200%' } } };
    expect(new IconThemeResolver(theme, '/t.json').definition('_big')).toMatchObject({ size: '200%' });
  });

  it('returns undefined for folders when the theme has no folder icons', () => {
    expect(r.resolve({ name: 'src', isFolder: true })).toBeUndefined();
  });
});

describe('IconThemeResolver (svg theme)', () => {
  const r = new IconThemeResolver(svgTheme, '/ext/mat/dist/theme.json');

  it('resolves svg paths', () => {
    expect(r.resolve({ name: 'a.ts', isFolder: false })).toEqual({ kind: 'svg', path: '/ext/mat/dist/icons/ts.svg' });
  });

  it('prefers the longest compound extension and file names', () => {
    expect(r.iconIdFor({ name: 'a.test.ts', isFolder: false })).toBe('test');
    expect(r.iconIdFor({ name: 'Dockerfile', isFolder: false })).toBe('docker');
  });

  it('resolves folders, named folders and roots', () => {
    expect(r.iconIdFor({ name: 'lib', isFolder: true })).toBe('folder');
    expect(r.iconIdFor({ name: 'SRC', isFolder: true })).toBe('folder-src');
    expect(r.iconIdFor({ name: 'ws', isFolder: true, isRoot: true })).toBe('root');
  });
});

describe('helpers', () => {
  it('extensionCandidates', () => {
    expect(extensionCandidates('a.test.spec.ts')).toEqual(['test.spec.ts', 'spec.ts', 'ts']);
    expect(extensionCandidates('.gitignore')).toEqual([]);
    expect(extensionCandidates('noext')).toEqual([]);
  });

  it('decodeFontCharacter', () => {
    expect(decodeFontCharacter('\\E07A')).toBe('\uE07A');
    expect(decodeFontCharacter('x')).toBe('x');
  });

  it('LanguageLookup', () => {
    const l = new LanguageLookup();
    l.add('yaml', ['.yaml', '.yml']);
    l.add('dockerfile', [], ['Dockerfile']);
    expect(l.languageFor('a.YML')).toBe('yaml');
    expect(l.languageFor('dockerfile')).toBe('dockerfile');
    expect(l.languageFor('x.zz')).toBeUndefined();
  });
});
