import { existsSync, readFileSync } from 'fs';
import * as path from 'path';
import { describe, expect, it } from 'vitest';
import { IconQuery, IconThemeDocument, IconThemeResolver } from '../../src/core/iconTheme';
import { parseJsonc } from '../../src/core/jsonc';

// The "IntelliJ New UI" file icon theme shipped in media/ (spec: Explorer › Icon theme).
const themeFile = path.resolve(__dirname, '../../media/icon-theme/intellij-new-ui.json');
const doc = parseJsonc<IconThemeDocument & Record<string, unknown>>(readFileSync(themeFile, 'utf8'));
const pkg = JSON.parse(readFileSync(path.resolve(__dirname, '../../package.json'), 'utf8'));

const iconFile = (kind: 'dark' | 'light', q: IconQuery): string | undefined => {
  const icon = new IconThemeResolver(doc, themeFile, kind).resolve(q);
  return icon?.kind === 'svg' ? path.basename(icon.path) : undefined;
};

/** Every icon id referenced by a theme's association object. */
function referencedIds(assoc: Record<string, unknown>): string[] {
  return Object.entries(assoc).flatMap(([key, value]) => {
    if (key === 'iconDefinitions' || key === 'light' || key === 'highContrast' || key === 'hidesExplorerArrows') return [];
    if (typeof value === 'string') return [value];
    return Object.values(value as Record<string, string>);
  });
}

describe('IntelliJ New UI icon theme', () => {
  it('is contributed by package.json', () => {
    expect(pkg.contributes.iconThemes).toEqual([
      { id: 'intellij-new-ui', label: 'IntelliJ New UI', path: './media/icon-theme/intellij-new-ui.json' },
    ]);
  });

  it('defines every referenced icon, and every icon file exists', () => {
    const defs = doc.iconDefinitions ?? {};
    for (const id of [...referencedIds(doc), ...referencedIds(doc.light as Record<string, unknown>)]) {
      expect(defs[id], id).toBeDefined();
    }
    for (const [id, def] of Object.entries(defs)) {
      expect(existsSync(path.resolve(path.dirname(themeFile), def.iconPath!)), id).toBe(true);
    }
  });

  it('records the Apache-2.0 source of every vendored SVG', () => {
    for (const def of Object.values(doc.iconDefinitions ?? {})) {
      const svg = readFileSync(path.resolve(path.dirname(themeFile), def.iconPath!), 'utf8');
      expect(svg).toMatch(/^<!-- From JetBrains\/intellij-community@\w+:platform\/icons\/src\/expui\/.+\.svg \(Apache License 2\.0/);
    }
  });

  it('resolves folders like the IntelliJ Project view', () => {
    expect(iconFile('dark', { name: 'infra-management', isFolder: true, isRoot: true })).toBe('module_dark.svg');
    expect(iconFile('dark', { name: '.github', isFolder: true })).toBe('folderGithub_dark.svg');
    expect(iconFile('dark', { name: 'ansible', isFolder: true })).toBe('folder_dark.svg');
    expect(iconFile('dark', { name: 'node_modules', isFolder: true })).toBe('excludeRoot_dark.svg');
  });

  it('resolves files by name, extension and language id', () => {
    expect(iconFile('dark', { name: 'README.md', isFolder: false })).toBe('markdown_dark.svg');
    expect(iconFile('dark', { name: 'pvc.yaml', isFolder: false })).toBe('yaml_dark.svg');
    expect(iconFile('dark', { name: '.trivyignore.yaml', isFolder: false })).toBe('yaml_dark.svg');
    expect(iconFile('dark', { name: 'renovate.json', isFolder: false })).toBe('json_dark.svg');
    expect(iconFile('dark', { name: '.gitignore', isFolder: false })).toBe('ignored_dark.svg');
    expect(iconFile('dark', { name: 'Dockerfile', isFolder: false })).toBe('docker_dark.svg');
    expect(iconFile('dark', { name: 'build.gradle.kts', isFolder: false })).toBe('gradle_dark.svg');
    expect(iconFile('dark', { name: 'run', isFolder: false, languageId: 'shellscript' })).toBe('shell_dark.svg');
    expect(iconFile('dark', { name: 'unknown.zzz', isFolder: false })).toBe('text_dark.svg');
  });

  it('uses the light SVGs in light themes', () => {
    expect(iconFile('light', { name: 'x', isFolder: true, isRoot: true })).toBe('module.svg');
    expect(iconFile('light', { name: 'ansible', isFolder: true })).toBe('folder.svg');
    expect(iconFile('light', { name: '.github', isFolder: true })).toBe('folderGithub.svg');
    expect(iconFile('light', { name: 'pvc.yaml', isFolder: false })).toBe('yaml.svg');
    expect(iconFile('light', { name: 'unknown.zzz', isFolder: false })).toBe('text.svg');
  });
});
