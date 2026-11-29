import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/preact';
import { Highlighted, splitByRanges } from '../../webview-ui/shared/Highlighted';
import { overlayRanges } from '../../webview-ui/shared/tokens';

describe('splitByRanges', () => {
  it('splits text into highlighted and plain segments', () => {
    expect(splitByRanges('hello world', [[0, 2], [6, 11]])).toEqual([
      { text: 'he', hl: true },
      { text: 'llo ', hl: false },
      { text: 'world', hl: true },
    ]);
  });
  it('handles overlapping, unsorted and empty ranges', () => {
    expect(splitByRanges('abcdef', [[3, 5], [1, 4], [2, 2]])).toEqual([
      { text: 'a', hl: false },
      { text: 'bcd', hl: true },
      { text: 'e', hl: true },
      { text: 'f', hl: false },
    ]);
  });
  it('renders <mark> elements', () => {
    const { container } = render(<Highlighted text="infra-management" ranges={[[0, 5]]} />);
    expect(container.querySelector('mark.hl')?.textContent).toBe('infra');
    expect(container.textContent).toBe('infra-management');
  });
});

describe('overlayRanges', () => {
  it('splits tokens on range boundaries and keeps colors', () => {
    const out = overlayRanges([{ t: 'const ', c: '#f00' }, { t: 'needle', c: '#0f0' }, { t: ' = 1' }], [[8, 12]]);
    expect(out.map((t) => [t.t, t.c, !!t.hl])).toEqual([
      ['const ', '#f00', false],
      ['ne', '#0f0', false],
      ['edle', '#0f0', true],
      [' = 1', undefined, false],
    ]);
  });
  it('highlights ranges spanning several tokens', () => {
    const out = overlayRanges([{ t: 'ab' }, { t: 'cd' }], [[1, 3]]);
    expect(out.map((t) => [t.t, !!t.hl])).toEqual([['a', false], ['b', true], ['c', true], ['d', false]]);
  });
  it('returns tokens unchanged without ranges', () => {
    const tokens = [{ t: 'x' }];
    expect(overlayRanges(tokens, [])).toBe(tokens);
  });
});
