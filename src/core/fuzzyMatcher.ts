/**
 * IntelliJ-like "Goto File" matcher.
 *
 * Rules (modelled on IntelliJ's MinusculeMatcher with a leading `*`):
 *  - matching is case-insensitive; exact-case matches score slightly higher;
 *  - pattern characters must appear in order;
 *  - the first fragment of the pattern may start anywhere in the name (substring),
 *    every following fragment (after a gap) must start at a "word start":
 *    index 0, after a separator (`-_. /`), a lower→upper camel hump or a letter↔digit boundary;
 *  - spaces in the pattern are ignored but force the next character onto a word start.
 */

export type Range = [start: number, end: number];

export interface MatchResult {
  score: number;
  ranges: Range[];
}

const SEPARATORS = new Set(['-', '_', '.', ' ', '/', '\\', '@', '(', ')', '[', ']']);

function isUpper(ch: string): boolean {
  return ch !== ch.toLowerCase() && ch === ch.toUpperCase();
}
function isDigit(ch: string): boolean {
  return ch >= '0' && ch <= '9';
}

/** Lowercase one UTF-16 unit, keeping it when lowercasing would change the length (e.g. `İ`). */
function foldUnit(ch: string): string {
  const lower = ch.toLowerCase();
  return lower.length === ch.length ? lower : ch;
}

/** Per-unit lowercase that preserves string length, so indexes map 1:1 onto the original name. */
function foldUnits(s: string): string {
  const lower = s.toLowerCase();
  if (lower.length === s.length) return lower;
  let out = '';
  for (let i = 0; i < s.length; i++) out += foldUnit(s[i]);
  return out;
}

export function computeWordStarts(name: string): boolean[] {
  const starts: boolean[] = new Array(name.length).fill(false);
  for (let i = 0; i < name.length; i++) {
    const ch = name[i];
    if (i === 0) {
      starts[i] = true;
      continue;
    }
    const prev = name[i - 1];
    if (SEPARATORS.has(prev) && !SEPARATORS.has(ch)) starts[i] = true;
    else if (isUpper(ch) && !isUpper(prev) && !SEPARATORS.has(prev)) starts[i] = true;
    else if (isDigit(ch) !== isDigit(prev) && !SEPARATORS.has(ch) && !SEPARATORS.has(prev)) starts[i] = true;
    else if (SEPARATORS.has(ch) && !SEPARATORS.has(prev)) starts[i] = true; // allow pattern "-x" / ".ts"
  }
  return starts;
}

const SCORE_CHAR = 1;
const SCORE_WORD_START = 8;
const SCORE_NAME_START = 12;
const SCORE_CONSECUTIVE = 5;
const SCORE_EXACT_CASE = 1;

/** Match `pattern` against `name`. Returns `null` when it doesn't match. */
export function fuzzyMatch(pattern: string, name: string): MatchResult | null {
  // Strip spaces but remember which pattern chars must land on a word start.
  const chars: string[] = [];
  const forceStart: boolean[] = [];
  let pendingForce = false;
  // Iterate UTF-16 code units (not code points) so pattern and name use the same units.
  for (let k = 0; k < pattern.length; k++) {
    const ch = pattern[k];
    if (ch === ' ' || ch === '*') {
      pendingForce = ch === ' ' && chars.length > 0;
      continue;
    }
    chars.push(ch);
    forceStart.push(pendingForce);
    pendingForce = false;
  }
  if (chars.length === 0) return { score: 0, ranges: [] };
  if (chars.length > name.length) return null;

  const lowerName = foldUnits(name);
  const lowerPat = chars.map(foldUnit);
  const wordStarts = computeWordStarts(name);
  const m = chars.length;
  const n = name.length;

  // Quick subsequence rejection.
  {
    let j = 0;
    for (let i = 0; i < n && j < m; i++) if (lowerName[i] === lowerPat[j]) j++;
    if (j < m) return null;
  }

  // memo[(pi * (n + 1) + ni) * 2 + contiguous] = best score (or -Infinity), choice stored separately.
  const size = (m + 1) * (n + 1) * 2;
  const memo = new Float64Array(size).fill(NaN);
  const choice = new Int32Array(size).fill(-1);

  const solve = (pi: number, ni: number, contiguous: number): number => {
    if (pi === m) return 0;
    if (n - ni < m - pi) return -Infinity;
    const key = (pi * (n + 1) + ni) * 2 + contiguous;
    const cached = memo[key];
    if (!Number.isNaN(cached)) return cached;
    let best = -Infinity;
    let bestJ = -1;
    for (let j = ni; j <= n - (m - pi); j++) {
      if (lowerName[j] !== lowerPat[pi]) continue;
      const isContinuation = contiguous === 1 && j === ni;
      const allowed = forceStart[pi]
        ? wordStarts[j]
        : isContinuation || pi === 0 || wordStarts[j];
      if (!allowed) continue;
      let s = SCORE_CHAR;
      if (j === 0) s += SCORE_NAME_START;
      else if (wordStarts[j]) s += SCORE_WORD_START;
      if (isContinuation) s += SCORE_CONSECUTIVE;
      if (name[j] === chars[pi]) s += SCORE_EXACT_CASE;
      if (pi === 0) s -= Math.min(j, 10) * 0.5; // prefer early first match
      const rest = solve(pi + 1, j + 1, 1);
      if (rest === -Infinity) continue;
      if (s + rest > best) {
        best = s + rest;
        bestJ = j;
      }
    }
    memo[key] = best;
    choice[key] = bestJ;
    return best;
  };

  const score = solve(0, 0, 0);
  if (score === -Infinity) return null;

  const positions: number[] = [];
  let pi = 0;
  let ni = 0;
  let contiguous = 0;
  while (pi < m) {
    const key = (pi * (n + 1) + ni) * 2 + contiguous;
    const j = choice[key];
    positions.push(j);
    pi++;
    ni = j + 1;
    contiguous = 1;
  }
  return { score, ranges: positionsToRanges(positions) };
}

export function positionsToRanges(positions: number[]): Range[] {
  const ranges: Range[] = [];
  for (const p of positions) {
    const last = ranges[ranges.length - 1];
    if (last && last[1] === p) last[1] = p + 1;
    else ranges.push([p, p + 1]);
  }
  return ranges;
}

export interface PathMatchResult {
  score: number;
  nameRanges: Range[];
  dirRanges: Range[];
}

/**
 * Match a pattern that may contain `/` against a (name, dir) pair.
 * "argo/prod/cm" → "cm" must match the name, "argo" and "prod" must match
 * directory segments in order.
 */
export function matchPath(pattern: string, name: string, dir: string): PathMatchResult | null {
  const normalized = pattern.replace(/\\/g, '/');
  if (!normalized.includes('/')) {
    const r = fuzzyMatch(normalized, name);
    return r ? { score: r.score, nameRanges: r.ranges, dirRanges: [] } : null;
  }
  const parts = normalized.split('/');
  const namePart = parts.pop() ?? '';
  const dirParts = parts.filter((p) => p.length > 0);

  const nameMatch = namePart ? fuzzyMatch(namePart, name) : { score: 0, ranges: [] };
  if (!nameMatch) return null;

  // Directory segments with their offsets inside `dir`.
  const segments: { text: string; offset: number }[] = [];
  let offset = 0;
  for (const seg of dir.split('/')) {
    if (seg) segments.push({ text: seg, offset });
    offset += seg.length + 1;
  }
  let segIndex = 0;
  let score = nameMatch.score;
  const dirRanges: Range[] = [];
  for (const part of dirParts) {
    let found = false;
    while (segIndex < segments.length) {
      const seg = segments[segIndex++];
      const r = fuzzyMatch(part, seg.text);
      if (r) {
        score += r.score * 0.5;
        for (const [s, e] of r.ranges) dirRanges.push([s + seg.offset, e + seg.offset]);
        found = true;
        break;
      }
    }
    if (!found) return null;
  }
  return { score, nameRanges: nameMatch.ranges, dirRanges };
}
