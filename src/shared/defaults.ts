import type { FindUiState, SearchEverywhereState } from './protocol';

export function defaultFindState(): FindUiState {
  return {
    options: { query: '', caseSensitive: false, wholeWord: false, regex: false, mask: null, scope: { kind: 'project' } },
    maskHistory: ['*.ts', '*.py', '*.yaml', '*.json', '*.md'],
    directoryHistory: [],
    multilineInput: false,
    openInNewTab: false,
    pinned: false,
    splitRatio: DEFAULT_SPLIT_RATIO,
  };
}

/** Default and bounds of the Find in Files results / preview split. */
export const DEFAULT_SPLIT_RATIO = 0.4;
export const MIN_SPLIT_RATIO = 0.1;
export const MAX_SPLIT_RATIO = 0.9;

/** Clamp a results / preview split ratio; anything that is not a finite number becomes the default. */
export function clampSplitRatio(ratio: unknown): number {
  if (typeof ratio !== 'number' || !Number.isFinite(ratio)) return DEFAULT_SPLIT_RATIO;
  return Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio));
}

export function defaultSearchEverywhereState(): SearchEverywhereState {
  return { query: '', everywhere: false, pinned: false };
}

/** Push `value` to the front of a history list (deduplicated, bounded). */
export function pushHistory(list: string[], value: string, max = 10): string[] {
  const v = value.trim();
  if (!v) return list;
  return [v, ...list.filter((x) => x !== v)].slice(0, max);
}
