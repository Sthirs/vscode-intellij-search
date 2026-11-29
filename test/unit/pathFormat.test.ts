import { describe, expect, it } from 'vitest';
import { basename, dirname, truncateMiddle } from '../../src/shared/pathFormat';

describe('truncateMiddle', () => {
  it('keeps short paths', () => expect(truncateMiddle('home/appsets', 40)).toBe('home/appsets'));

  it('keeps the head and as many trailing segments as fit', () => {
    expect(truncateMiddle('home/applications/immich/charts/common/templates', 30)).toBe('home/.../common/templates');
  });

  it('always keeps at least the last segment', () => {
    expect(truncateMiddle('home/a/b/very-long-last-segment-name', 15)).toBe('home/.../very-…');
  });

  it('ellipsizes two-segment paths at the end', () => {
    expect(truncateMiddle('abcdefghij/klmnopqrst', 10)).toBe('abcdefghi…');
  });

  it('never exceeds the budget', () => {
    const dir = 'home/infrastructure/system/argocd/overlays/production';
    for (let w = 5; w < dir.length; w++) expect(truncateMiddle(dir, w).length).toBeLessThanOrEqual(w);
  });
});

describe('basename/dirname', () => {
  it('handles posix and windows separators', () => {
    expect(basename('/a/b/c.txt')).toBe('c.txt');
    expect(basename('C:\\a\\b')).toBe('b');
    expect(dirname('/a/b/c.txt')).toBe('/a/b');
    expect(dirname('/a')).toBe('/');
    expect(dirname('a')).toBe('');
  });
});
