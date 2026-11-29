import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import * as path from 'path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { cleanError, listFiles, runTextSearch } from '../../src/services/ripgrepRunner';

describe('cleanError', () => {
  it('extracts ripgrep 15 regex errors', () => {
    expect(cleanError('rg: regex parse error:\n    (?:needle()\n    ^\nerror: unclosed group\n')).toBe('Invalid regex: unclosed group');
  });
  it('falls back to the last stderr line without the rg prefix', () => {
    expect(cleanError('rg: /nope: No such file or directory (os error 2)\n')).toBe('/nope: No such file or directory (os error 2)');
    expect(cleanError('')).toBe('ripgrep failed');
  });
});

// A fake `rg` executable: prints `stdout`, then `stderr`, and exits with `code`.
let dir = '';
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'fake-rg-'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));
let fakeId = 0;
function fakeRg(stdout: string, stderr: string, code: number): string {
  const file = path.join(dir, `rg-${++fakeId}.js`);
  writeFileSync(
    file,
    `#!/usr/bin/env node\nprocess.stdout.write(${JSON.stringify(stdout)});\nprocess.stderr.write(${JSON.stringify(stderr)});\nprocess.stdout.end(() => process.exit(${code}));\n`,
  );
  chmodSync(file, 0o755);
  return file;
}

const matchLine = (n: number, occurrences: number) =>
  JSON.stringify({
    type: 'match',
    data: {
      path: { text: `/ws/f${n}.txt` },
      lines: { text: 'a'.repeat(occurrences) + '\n' },
      line_number: 1,
      submatches: Array.from({ length: occurrences }, (_, i) => ({ start: i, end: i + 1 })),
    },
  }) + '\n';

const query = { query: 'a', caseSensitive: false, wholeWord: false, regex: false, mask: null };

describe('runTextSearch', () => {
  it('never delivers more occurrences than maxMatches and reports the limit', async () => {
    const rg = fakeRg(matchLine(1, 3) + matchLine(2, 2), '', 0);
    let delivered = 0;
    const summary = await runTextSearch(rg, query, { paths: ['/ws'] }, { onMatches: (ms) => ms.forEach((m) => (delivered += m.ranges.length)) }, new AbortController().signal, 4);
    expect(delivered).toBe(4);
    expect(summary.matchCount).toBe(4);
    expect(summary.limitHit).toBe(true);
  });

  it('keeps partial results of exit code 2 without an error (spec §5)', async () => {
    const rg = fakeRg(matchLine(1, 1), 'rg: /ws/secret: Permission denied (os error 13)\n', 2);
    const summary = await runTextSearch(rg, query, { paths: ['/ws'] }, { onMatches: () => undefined }, new AbortController().signal, 100);
    expect(summary.matchCount).toBe(1);
    expect(summary.error).toBeUndefined();
  });
});

describe('listFiles', () => {
  it('rejects when ripgrep fails without listing anything', async () => {
    const rg = fakeRg('', 'rg: ./: Permission denied (os error 13)\n', 2);
    await expect(listFiles(rg, dir, {})).rejects.toThrow('Permission denied');
  });

  it('keeps a partial listing and successful empty listings', async () => {
    expect(await listFiles(fakeRg('a.txt\nb/c.txt\n', 'rg: ./x: Permission denied\n', 2), dir, {})).toEqual(['a.txt', 'b/c.txt']);
    expect(await listFiles(fakeRg('', '', 1), dir, {})).toEqual([]);
  });
});
