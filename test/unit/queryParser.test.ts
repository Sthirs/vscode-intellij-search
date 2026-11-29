import { describe, expect, it } from 'vitest';
import { parseQuery } from '../../src/core/queryParser';

describe('parseQuery', () => {
  it('returns the plain pattern', () => expect(parseQuery(' foo.ts ')).toEqual({ pattern: 'foo.ts' }));
  it('parses :line', () => expect(parseQuery('foo.ts:42')).toEqual({ pattern: 'foo.ts', line: 42 }));
  it('parses :line:col', () => expect(parseQuery('foo.ts:42:7')).toEqual({ pattern: 'foo.ts', line: 42, column: 7 }));
  it('tolerates a trailing colon', () => expect(parseQuery('foo.ts:42:')).toEqual({ pattern: 'foo.ts', line: 42 }));
  it('ignores a bare :line', () => expect(parseQuery(':42')).toEqual({ pattern: ':42' }));
  it('clamps line 0 to 1', () => expect(parseQuery('a:0').line).toBe(1));
  it('keeps colons that are not followed by digits', () => expect(parseQuery('c:foo')).toEqual({ pattern: 'c:foo' }));
});
