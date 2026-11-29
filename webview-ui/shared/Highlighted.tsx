import type { Range } from '../../src/shared/protocol';

export interface HighlightedProps {
  text: string;
  ranges: Range[];
  className?: string;
  hlClass?: string;
}

/** Split text into plain and highlighted segments. */
export function splitByRanges(text: string, ranges: Range[]): { text: string; hl: boolean }[] {
  const sorted = [...ranges].filter(([s, e]) => e > s).sort((a, b) => a[0] - b[0]);
  const out: { text: string; hl: boolean }[] = [];
  let pos = 0;
  for (const [s0, e0] of sorted) {
    const s = Math.max(s0, pos);
    const e = Math.min(e0, text.length);
    if (e <= s) continue;
    if (s > pos) out.push({ text: text.slice(pos, s), hl: false });
    out.push({ text: text.slice(s, e), hl: true });
    pos = e;
  }
  if (pos < text.length) out.push({ text: text.slice(pos), hl: false });
  return out;
}

export function Highlighted({ text, ranges, className, hlClass = 'hl' }: HighlightedProps) {
  return (
    <span class={className}>
      {splitByRanges(text, ranges).map((seg, i) =>
        seg.hl ? (
          <mark key={i} class={hlClass}>
            {seg.text}
          </mark>
        ) : (
          seg.text
        ),
      )}
    </span>
  );
}
