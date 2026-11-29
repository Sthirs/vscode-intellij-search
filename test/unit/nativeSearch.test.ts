import { describe, expect, it } from 'vitest';
import { buildNativeSearchArgs } from '../../src/core/nativeSearch';
import type { FindOptions } from '../../src/shared/protocol';

const o: FindOptions = { query: 'q', caseSensitive: false, wholeWord: true, regex: false, mask: null, scope: { kind: 'project' } };

describe('buildNativeSearchArgs', () => {
  it('maps toggles', () => {
    expect(buildNativeSearchArgs(o, {})).toEqual({
      query: 'q', isRegex: false, isCaseSensitive: false, matchWholeWord: true,
      filesToInclude: '', filesToExclude: '', onlyOpenEditors: false, triggerSearch: true,
    });
  });
  it('maps masks', () => {
    const r = buildNativeSearchArgs({ ...o, mask: '*.ts, !*.test.ts' }, {});
    expect([r.filesToInclude, r.filesToExclude]).toEqual(['*.ts', '*.test.ts']);
  });
  it('combines directories with masks', () => {
    expect(buildNativeSearchArgs({ ...o, mask: '*.ts,*.js' }, { directories: ['/a/b/'] }).filesToInclude).toBe('/a/b/**/*.ts, /a/b/**/*.js');
    expect(buildNativeSearchArgs(o, { directories: ['C:\\x'], recursive: false }).filesToInclude).toBe('C:/x/*');
    expect(buildNativeSearchArgs(o, { directories: ['/d'] }).filesToInclude).toBe('/d/**');
  });
  it('excludes nested files for non-recursive directories', () => {
    const r = buildNativeSearchArgs({ ...o, mask: '*.ts, !*.d.ts' }, { directories: ['/ws/src'], recursive: false });
    expect([r.filesToInclude, r.filesToExclude]).toEqual(['/ws/src/*.ts', '*.d.ts, /ws/src/*/*']);
    expect(buildNativeSearchArgs(o, { directories: ['/ws/src'] }).filesToExclude).toBe('');
  });
  it('maps file and open-editor scopes', () => {
    expect(buildNativeSearchArgs({ ...o, mask: '*.ts' }, { files: ['/a/x.md'] }).filesToInclude).toBe('/a/x.md');
    expect(buildNativeSearchArgs(o, { onlyOpenEditors: true }).onlyOpenEditors).toBe(true);
  });
});
