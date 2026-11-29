import { describe, expect, it } from 'vitest';
import { nameTier, rankCandidates, recentBoost } from '../../src/core/ranker';

const c = (id: string, isFolder = false) => {
  const slash = id.lastIndexOf('/');
  return { id, name: id.slice(slash + 1), dir: slash === -1 ? '' : id.slice(0, slash), isFolder };
};

describe('nameTier', () => {
  it('ranks exact > prefix > other', () => {
    expect(nameTier('pvc', 'pvc.yaml')).toBe(3);
    expect(nameTier('pvc.yaml', 'pvc.yaml')).toBe(3);
    expect(nameTier('pv', 'pvc.yaml')).toBe(2);
    expect(nameTier('vc', 'pvc.yaml')).toBe(1);
  });
});

describe('rankCandidates', () => {
  const items = [
    c('home/appsets/infra-prod-appset.yaml'),
    c('home/infrastructure', true),
    c('home/infrastructure/infrastructure.yaml'),
    c('home/x/my-infra-thing.yaml'),
    c('README.md'),
  ];

  it('filters non-matching candidates', () => {
    const r = rankCandidates(items, 'infra');
    expect(r.map((x) => x.item.id)).not.toContain('README.md');
    expect(r).toHaveLength(4);
  });

  it('puts exact name matches first', () => {
    const r = rankCandidates(items, 'infrastructure');
    expect(r[0].item.id).toBe('home/infrastructure/infrastructure.yaml');
    expect(r[1].item.id).toBe('home/infrastructure');
  });

  it('prefers prefix matches over substring matches', () => {
    const r = rankCandidates(items, 'infra');
    const ids = r.map((x) => x.item.id);
    expect(ids.indexOf('home/x/my-infra-thing.yaml')).toBe(ids.length - 1);
  });

  it('ranks backslash path queries like slash queries', () => {
    const files = [c('src/config.ts'), c('src/config-extra.ts')];
    const recent = new Map([['src/config-extra.ts', 0]]);
    expect(rankCandidates(files, 'src\\config', { recent })[0].item.id).toBe('src/config.ts');
    expect(rankCandidates(files, 'src/config', { recent })[0].item.id).toBe('src/config.ts');
  });

  it('boosts recently used files', () => {
    const recent = new Map([['home/appsets/infra-prod-appset.yaml', 0]]);
    const r = rankCandidates(items, 'infra', { recent });
    expect(r[0].item.id).toBe('home/appsets/infra-prod-appset.yaml');
  });

  it('respects the limit', () => {
    expect(rankCandidates(items, 'infra', { limit: 2 })).toHaveLength(2);
  });

  it('puts folders after files with equal score', () => {
    const r = rankCandidates([c('a/docs', true), c('b/docs')], 'docs');
    expect(r.map((x) => x.item.isFolder)).toEqual([false, true]);
  });

  it('decays the recent boost with rank', () => {
    expect(recentBoost(0)).toBeGreaterThan(recentBoost(10));
    expect(recentBoost(undefined)).toBe(0);
    expect(recentBoost(1000)).toBe(0);
  });
});
