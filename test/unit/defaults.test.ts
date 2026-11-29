import { describe, expect, it } from 'vitest';
import { clampSplitRatio, DEFAULT_SPLIT_RATIO, defaultFindState, MAX_SPLIT_RATIO, MIN_SPLIT_RATIO } from '../../src/shared/defaults';

describe('clampSplitRatio', () => {
  it('keeps ratios inside the bounds', () => {
    expect(clampSplitRatio(0.25)).toBe(0.25);
    expect(clampSplitRatio(MIN_SPLIT_RATIO)).toBe(MIN_SPLIT_RATIO);
    expect(clampSplitRatio(MAX_SPLIT_RATIO)).toBe(MAX_SPLIT_RATIO);
  });

  it('clamps ratios outside the bounds', () => {
    expect(clampSplitRatio(0)).toBe(MIN_SPLIT_RATIO);
    expect(clampSplitRatio(-3)).toBe(MIN_SPLIT_RATIO);
    expect(clampSplitRatio(1)).toBe(MAX_SPLIT_RATIO);
  });

  it('falls back to the default for anything that is not a finite number', () => {
    for (const v of [undefined, null, NaN, Infinity, '0.5', {}]) expect(clampSplitRatio(v)).toBe(DEFAULT_SPLIT_RATIO);
  });

  it('is the default of the Find in Files state', () => {
    expect(defaultFindState().splitRatio).toBe(DEFAULT_SPLIT_RATIO);
  });
});
