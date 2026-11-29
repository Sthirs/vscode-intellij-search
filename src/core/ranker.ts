import { matchPath, Range } from './fuzzyMatcher';

export interface RankCandidate {
  /** Stable id (absolute path). */
  id: string;
  name: string;
  /** Directory used for path matching, `/` separated (relative to the workspace folder). */
  dir: string;
  isFolder: boolean;
}

export interface RankedItem<T extends RankCandidate> {
  item: T;
  score: number;
  nameRanges: Range[];
  dirRanges: Range[];
}

export interface RankOptions {
  limit?: number;
  /** id → MRU position (0 = most recent). */
  recent?: ReadonlyMap<string, number>;
}

const TIER_EXACT = 3;
const TIER_PREFIX = 2;
const TIER_WORD = 1;

function stripExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function nameTier(pattern: string, name: string): number {
  const p = pattern.toLowerCase().replace(/\s+/g, '');
  const n = name.toLowerCase();
  if (!p) return 0;
  if (n === p || stripExtension(n) === p) return TIER_EXACT;
  if (n.startsWith(p)) return TIER_PREFIX;
  return TIER_WORD;
}

export function recentBoost(rank: number | undefined): number {
  if (rank === undefined) return 0;
  return Math.max(0, 40 - rank);
}

/** Filter + sort candidates for a Search Everywhere query. */
export function rankCandidates<T extends RankCandidate>(
  candidates: Iterable<T>,
  pattern: string,
  options: RankOptions = {},
): RankedItem<T>[] {
  const limit = options.limit ?? 200;
  const trimmed = pattern.trim().replace(/\\/g, '/');
  const out: RankedItem<T>[] = [];
  const namePattern = trimmed.includes('/') ? trimmed.slice(trimmed.lastIndexOf('/') + 1) : trimmed;
  for (const item of candidates) {
    const m = matchPath(trimmed, item.name, item.dir);
    if (!m) continue;
    const tier = namePattern ? nameTier(namePattern, item.name) : 0;
    const score = tier * 10_000 + m.score + recentBoost(options.recent?.get(item.id));
    out.push({ item, score, nameRanges: m.nameRanges, dirRanges: m.dirRanges });
  }
  out.sort(compareRanked);
  return out.slice(0, limit);
}

export function compareRanked<T extends RankCandidate>(a: RankedItem<T>, b: RankedItem<T>): number {
  if (b.score !== a.score) return b.score - a.score;
  if (a.item.isFolder !== b.item.isFolder) return a.item.isFolder ? 1 : -1;
  if (a.item.name.length !== b.item.name.length) return a.item.name.length - b.item.name.length;
  const depthA = a.item.dir.split('/').length;
  const depthB = b.item.dir.split('/').length;
  if (depthA !== depthB) return depthA - depthB;
  return a.item.id.localeCompare(b.item.id);
}
