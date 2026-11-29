import type { FindUiState, SearchEverywhereState } from './protocol';

export function defaultFindState(): FindUiState {
  return {
    options: { query: '', caseSensitive: false, wholeWord: false, regex: false, mask: null, scope: { kind: 'project' } },
    maskHistory: ['*.ts', '*.py', '*.yaml', '*.json', '*.md'],
    directoryHistory: [],
    multilineInput: false,
    openInNewTab: false,
    pinned: false,
  };
}

export function defaultSearchEverywhereState(): SearchEverywhereState {
  return { query: '', everywhere: false, pinned: false, size: null };
}

/** Push `value` to the front of a history list (deduplicated, bounded). */
export function pushHistory(list: string[], value: string, max = 10): string[] {
  const v = value.trim();
  if (!v) return list;
  return [v, ...list.filter((x) => x !== v)].slice(0, max);
}
