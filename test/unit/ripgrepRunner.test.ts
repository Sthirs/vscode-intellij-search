import { describe, expect, it } from 'vitest';
import { cleanError } from '../../src/services/ripgrepRunner';

describe('cleanError', () => {
  it('extracts ripgrep 15 regex errors', () => {
    expect(cleanError('rg: regex parse error:\n    (?:needle()\n    ^\nerror: unclosed group\n')).toBe('Invalid regex: unclosed group');
  });
  it('falls back to the last stderr line without the rg prefix', () => {
    expect(cleanError('rg: /nope: No such file or directory (os error 2)\n')).toBe('/nope: No such file or directory (os error 2)');
    expect(cleanError('')).toBe('ripgrep failed');
  });
});
