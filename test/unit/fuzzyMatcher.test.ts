import { describe, expect, it } from 'vitest';
import { computeWordStarts, fuzzyMatch, matchPath, positionsToRanges } from '../../src/core/fuzzyMatcher';

const hl = (name: string, ranges: [number, number][]) => ranges.map(([s, e]) => name.slice(s, e));

describe('computeWordStarts', () => {
  it('marks separators, camel humps and digit boundaries', () => {
    const name = 'fooBar-baz_9x';
    const starts = computeWordStarts(name);
    const idx = starts.flatMap((s, i) => (s ? [i] : []));
    expect(idx.map((i) => name[i])).toEqual(['f', 'B', '-', 'b', '_', '9', 'x']);
  });
});

describe('fuzzyMatch', () => {
  it('matches a prefix contiguously', () => {
    const r = fuzzyMatch('infra', 'infra-management')!;
    expect(r).not.toBeNull();
    expect(hl('infra-management', r.ranges)).toEqual(['infra']);
  });

  it('is case-insensitive', () => {
    expect(fuzzyMatch('README', 'readme.md')).not.toBeNull();
    expect(fuzzyMatch('readme', 'README.md')).not.toBeNull();
  });

  it('matches word starts across separators', () => {
    const name = 'infra-prod-appset.yaml';
    const r = fuzzyMatch('ipa', name)!;
    expect(hl(name, r.ranges)).toEqual(['i', 'p', 'a']);
  });

  it('matches camel humps', () => {
    const name = 'SearchEverywherePanel.ts';
    const r = fuzzyMatch('SEP', name)!;
    expect(hl(name, r.ranges)).toEqual(['S', 'E', 'P']);
  });

  it('allows the first fragment to be a substring (leading *)', () => {
    const name = 'artifacthub-repo.yml';
    const r = fuzzyMatch('fact', name)!;
    expect(hl(name, r.ranges)).toEqual(['fact']);
  });

  it('rejects scattered letters that are not on word starts', () => {
    expect(fuzzyMatch('ia', 'xinxa')).toBeNull();
    expect(fuzzyMatch('xyz', 'abc')).toBeNull();
  });

  it('rejects patterns longer than the name', () => {
    expect(fuzzyMatch('abcdef', 'abc')).toBeNull();
  });

  it('prefers word-start placements over mid-word ones', () => {
    const name = 'argocd-cm.yaml';
    const r = fuzzyMatch('cm', name)!;
    expect(r.ranges).toEqual([[7, 9]]);
  });

  it('treats spaces as word-start separators', () => {
    const name = 'rbac_aggregation_rule_test.yaml';
    const r = fuzzyMatch('rbac test', name)!;
    expect(hl(name, r.ranges)).toEqual(['rbac', 'test']);
  });

  it('matches extensions with dots', () => {
    const name = 'pvc.yaml';
    expect(hl(name, fuzzyMatch('.yaml', name)!.ranges)).toEqual(['.yaml']);
  });

  it('scores a prefix match above a substring match', () => {
    expect(fuzzyMatch('infra', 'infra.yaml')!.score).toBeGreaterThan(fuzzyMatch('infra', 'my-xinfra.yaml')!.score);
  });

  it('returns an empty match for empty patterns', () => {
    expect(fuzzyMatch('', 'anything')).toEqual({ score: 0, ranges: [] });
  });
});

describe('positionsToRanges', () => {
  it('merges consecutive positions', () => {
    expect(positionsToRanges([0, 1, 2, 5, 7, 8])).toEqual([[0, 3], [5, 6], [7, 9]]);
  });
});

describe('matchPath', () => {
  it('matches name-only patterns against the name', () => {
    const r = matchPath('cm', 'argocd-cm.yaml', 'home/infrastructure/argocd')!;
    expect(r.dirRanges).toEqual([]);
    expect(r.nameRanges.length).toBeGreaterThan(0);
  });

  it('matches directory fragments in order', () => {
    const dir = 'home/infrastructure/system/argocd/overlays/production';
    const r = matchPath('argo/prod/cm', 'argocd-cm.yaml', dir)!;
    expect(r).not.toBeNull();
    expect(r.dirRanges.map(([s, e]) => dir.slice(s, e))).toEqual(['argo', 'prod']);
  });

  it('fails when directory fragments are out of order', () => {
    expect(matchPath('prod/argo/cm', 'argocd-cm.yaml', 'argocd/production')).toBeNull();
  });

  it('supports a trailing slash (folder contents)', () => {
    expect(matchPath('argocd/', 'x.yaml', 'home/argocd')).not.toBeNull();
  });
});

describe('fuzzyMatch with non-BMP and length-changing characters', () => {
  it('matches emoji in the pattern', () => {
    const r = fuzzyMatch('😀', '😀notes.txt');
    expect(r).not.toBeNull();
    expect(hl('😀notes.txt', r!.ranges)).toEqual(['😀']);
  });

  it('keeps original offsets when lowercasing changes the length', () => {
    const name = 'İfoo.ts';
    expect(hl(name, fuzzyMatch('foo', name)!.ranges)).toEqual(['foo']);
    expect(hl(name, fuzzyMatch('ts', name)!.ranges)).toEqual(['ts']);
  });
});
