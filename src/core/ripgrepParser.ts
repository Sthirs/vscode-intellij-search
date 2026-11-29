import type { Range } from '../shared/protocol';

export interface RgMatch {
  file: string;
  /** 1-based. */
  line: number;
  /** First line of the match (without line terminator). */
  text: string;
  /** UTF-16 ranges inside `text`. Multi-line matches are clipped to the end of the first line. */
  ranges: Range[];
}

interface RgData {
  text?: string;
  bytes?: string;
}

interface RgMatchMessage {
  type: 'match';
  data: {
    path: RgData;
    lines: RgData;
    line_number: number | null;
    submatches: { start: number; end: number }[];
  };
}

const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8');

function decodeData(d: RgData): { text: string; bytes: Uint8Array } {
  if (d.text !== undefined) return { text: d.text, bytes: encoder.encode(d.text) };
  const bytes = base64ToBytes(d.bytes ?? '');
  return { text: decoder.decode(bytes), bytes };
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Convert a UTF-8 byte offset into a UTF-16 index for `bytes`. */
export function byteOffsetToUtf16(bytes: Uint8Array, byteOffset: number): number {
  return decoder.decode(bytes.subarray(0, Math.min(byteOffset, bytes.length))).length;
}

export function parseMatchMessage(msg: RgMatchMessage): RgMatch {
  const file = decodeData(msg.data.path).text;
  const { text: allText, bytes } = decodeData(msg.data.lines);
  const firstNl = allText.indexOf('\n');
  const firstLine = (firstNl === -1 ? allText : allText.slice(0, firstNl)).replace(/\r$/, '');
  const ranges: Range[] = [];
  for (const sm of msg.data.submatches) {
    const start = byteOffsetToUtf16(bytes, sm.start);
    if (start > firstLine.length) continue; // submatch starts on a later line
    let end = byteOffsetToUtf16(bytes, sm.end);
    end = Math.min(end, firstLine.length);
    if (end < start) continue;
    ranges.push([start, end]);
  }
  return { file, line: msg.data.line_number ?? 0, text: firstLine, ranges };
}

/** Incremental parser for `rg --json` output. */
export class RipgrepJsonParser {
  private buffer = '';

  /** Feed a chunk of stdout; returns the matches completed by it. */
  push(chunk: string): RgMatch[] {
    this.buffer += chunk;
    const out: RgMatch[] = [];
    let nl: number;
    while ((nl = this.buffer.indexOf('\n')) !== -1) {
      const line = this.buffer.slice(0, nl);
      this.buffer = this.buffer.slice(nl + 1);
      this.parseLine(line, out);
    }
    return out;
  }

  end(): RgMatch[] {
    const out: RgMatch[] = [];
    if (this.buffer.trim()) this.parseLine(this.buffer, out);
    this.buffer = '';
    return out;
  }

  private parseLine(line: string, out: RgMatch[]): void {
    if (!line.trim()) return;
    let msg: { type?: string };
    try {
      msg = JSON.parse(line);
    } catch {
      return;
    }
    if (msg.type === 'match') out.push(parseMatchMessage(msg as RgMatchMessage));
  }
}

/**
 * Make a match line presentable: strip leading whitespace and, for very long
 * lines, keep a window around the first match. Ranges are shifted accordingly.
 */
export function clipLine(text: string, ranges: Range[], maxChars = 400): { text: string; ranges: Range[] } {
  let start = text.length - text.trimStart().length;
  let end = text.trimEnd().length;
  if (end < start) end = start;
  if (end - start > maxChars) {
    const first = ranges[0]?.[0] ?? start;
    const windowStart = Math.max(start, Math.min(first - Math.floor(maxChars / 4), end - maxChars));
    start = windowStart;
    end = Math.min(end, start + maxChars);
  }
  const clipped = text.slice(start, end);
  const shifted: Range[] = [];
  for (const [s, e] of ranges) {
    const ns = Math.max(0, s - start);
    const ne = Math.min(clipped.length, e - start);
    if (ne > ns) shifted.push([ns, ne]);
  }
  const prefix = start > 0 && text.slice(0, start).trim() ? '…' : '';
  const suffix = end < text.trimEnd().length ? '…' : '';
  return {
    text: prefix + clipped + suffix,
    ranges: prefix ? shifted.map(([s, e]) => [s + 1, e + 1] as Range) : shifted,
  };
}
