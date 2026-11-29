import { readFileSync } from 'fs';
import { join } from 'path';
import { describe, expect, it } from 'vitest';
import { RipgrepJsonParser, byteOffsetToUtf16, byteOffsetsToUtf16, clipLine, parseMatchMessage } from '../../src/core/ripgrepParser';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');

describe('RipgrepJsonParser', () => {
  it('converts UTF-8 byte offsets to UTF-16 ranges (accents + emoji)', () => {
    const matches = new RipgrepJsonParser().push(fixture('rg-multibyte.jsonl'));
    const multi = matches.find((m) => m.file === 'multi.txt')!;
    expect(multi.line).toBe(1);
    expect(multi.text).toBe('héllo wörld 🎉 needle and needle');
    expect(multi.ranges).toEqual([[15, 21], [26, 32]]);
    for (const [s, e] of multi.ranges) expect(multi.text.slice(s, e)).toBe('needle');
  });

  it('decodes non-UTF-8 lines given as base64 bytes', () => {
    const matches = new RipgrepJsonParser().push(fixture('rg-multibyte.jsonl'));
    const bin = matches.find((m) => m.file === 'bin.txt')!;
    expect(bin.text.slice(bin.ranges[0][0], bin.ranges[0][1])).toBe('needle');
  });

  it('clips multiline matches to the first line', () => {
    const [m] = new RipgrepJsonParser().push(fixture('rg-multiline.jsonl'));
    expect(m.text).toBe('start foo');
    expect(m.ranges).toEqual([[6, 9]]);
  });

  it('handles chunks split in the middle of a line', () => {
    const data = fixture('rg-multibyte.jsonl');
    const parser = new RipgrepJsonParser();
    const out = [];
    for (let i = 0; i < data.length; i += 7) out.push(...parser.push(data.slice(i, i + 7)));
    out.push(...parser.end());
    expect(out).toHaveLength(2);
  });

  it('ignores garbage and non-match messages', () => {
    const parser = new RipgrepJsonParser();
    expect(parser.push('not json\n{"type":"begin","data":{}}\n')).toEqual([]);
  });

  it('parses a trailing line without newline on end()', () => {
    const line = fixture('rg-multiline.jsonl').split('\n').find((l) => l.includes('"match"'))!;
    const parser = new RipgrepJsonParser();
    expect(parser.push(line)).toEqual([]);
    expect(parser.end()).toHaveLength(1);
  });
});

describe('byteOffsetToUtf16', () => {
  it('counts surrogate pairs as two units', () => {
    const bytes = new TextEncoder().encode('🎉x');
    expect(byteOffsetToUtf16(bytes, 4)).toBe(2);
  });
});

describe('byteOffsetsToUtf16', () => {
  it('converts unsorted offsets in one pass, across multibyte characters', () => {
    const bytes = new TextEncoder().encode('aé😀b');
    expect(byteOffsetsToUtf16(bytes, [7, 0, 3, 1, 8, 99])).toEqual([4, 0, 2, 1, 5, 5]);
  });

  it('stays fast for a 1 MiB line with a match on every character', () => {
    const line = 'a'.repeat(1 << 20);
    const submatches = Array.from({ length: line.length }, (_, i) => ({ start: i, end: i + 1 }));
    const t0 = performance.now();
    const m = parseMatchMessage({
      type: 'match',
      data: { path: { text: '/f' }, lines: { text: line }, line_number: 1, submatches },
    });
    expect(m.ranges).toHaveLength(line.length);
    expect(m.ranges[12345]).toEqual([12345, 12346]);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});

describe('clipLine', () => {
  it('keeps whitespace that belongs to a match', () => {
    expect(clipLine('word  ', [[4, 6]])).toEqual({ text: 'word  ', ranges: [[4, 6]] });
    expect(clipLine('  x', [[0, 1]])).toEqual({ text: '  x', ranges: [[0, 1]] });
  });

  it('strips leading/trailing whitespace and shifts ranges', () => {
    expect(clipLine('    foo bar  ', [[8, 11]])).toEqual({ text: 'foo bar', ranges: [[4, 7]] });
  });

  it('windows very long lines around the first match', () => {
    const text = 'a'.repeat(1000) + 'NEEDLE' + 'b'.repeat(1000);
    const r = clipLine(text, [[1000, 1006]], 100);
    expect(r.text.startsWith('…')).toBe(true);
    expect(r.text.endsWith('…')).toBe(true);
    const [s, e] = r.ranges[0];
    expect(r.text.slice(s, e)).toBe('NEEDLE');
    expect(r.text.length).toBeLessThanOrEqual(102);
  });

  it('drops ranges outside the clipped window', () => {
    const text = 'x'.repeat(50) + 'A' + 'x'.repeat(500) + 'B';
    const r = clipLine(text, [[50, 51], [551, 552]], 100);
    expect(r.ranges).toHaveLength(1);
  });
});
