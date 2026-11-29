import { describe, expect, it } from 'vitest';
import { maskToExcludePattern, maskToIncludePattern, parseFileMask } from '../../src/core/fileMask';

describe('parseFileMask', () => {
  it('returns nothing for empty masks', () => {
    expect(parseFileMask(null)).toEqual([]);
    expect(parseFileMask('  ')).toEqual([]);
  });
  it('splits on commas and semicolons', () => {
    expect(parseFileMask('*.py, *.ts;*.tsx')).toEqual(['*.py', '*.ts', '*.tsx']);
  });
  it('keeps commas inside brace alternatives and classes', () => {
    expect(parseFileMask('*.{ts,tsx}, !*.{spec,test}.ts; [a,b].md')).toEqual(['*.{ts,tsx}', '!*.{spec,test}.ts', '[a,b].md']);
  });
  it('keeps escaped separators', () => expect(parseFileMask('a\\,b.txt, c.txt')).toEqual(['a\\,b.txt', 'c.txt']));
  it('keeps negations', () => expect(parseFileMask('*.ts, !*.test.ts')).toEqual(['*.ts', '!*.test.ts']));
  it('expands .ext shorthand', () => expect(parseFileMask('.yaml, !.md')).toEqual(['*.yaml', '!*.md']));
  it('keeps literal file names', () => expect(parseFileMask('deep.txt, !unicode.txt, Makefile')).toEqual(['deep.txt', '!unicode.txt', 'Makefile']));
  it('keeps path globs untouched', () => expect(parseFileMask('src/**')).toEqual(['src/**']));
  it('builds native include/exclude patterns', () => {
    expect(maskToIncludePattern('*.ts, !*.test.ts, *.js')).toBe('*.ts, *.js');
    expect(maskToExcludePattern('*.ts, !*.test.ts')).toBe('*.test.ts');
  });
});
