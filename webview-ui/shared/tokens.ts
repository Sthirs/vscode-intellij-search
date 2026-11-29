import type { Range, Token } from '../../src/shared/protocol';

export interface OverlayToken extends Token {
  hl?: boolean;
}

/** Split syntax tokens so that the given character ranges can be highlighted. */
export function overlayRanges(tokens: Token[], ranges: Range[]): OverlayToken[] {
  if (!ranges.length) return tokens;
  const out: OverlayToken[] = [];
  let offset = 0;
  for (const tok of tokens) {
    const start = offset;
    const end = offset + tok.t.length;
    offset = end;
    // Boundaries inside this token.
    const cuts = new Set<number>([start, end]);
    for (const [s, e] of ranges) {
      if (s > start && s < end) cuts.add(s);
      if (e > start && e < end) cuts.add(e);
    }
    const points = [...cuts].sort((a, b) => a - b);
    for (let i = 0; i < points.length - 1; i++) {
      const a = points[i];
      const b = points[i + 1];
      const hl = ranges.some(([s, e]) => s <= a && b <= e);
      const piece: OverlayToken = { ...tok, t: tok.t.slice(a - start, b - start) };
      if (hl) piece.hl = true;
      out.push(piece);
    }
  }
  return out;
}
