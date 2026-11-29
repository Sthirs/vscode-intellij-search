import { spawn } from 'child_process';
import { buildListFilesArgs, buildSearchArgs, RipgrepContext, RipgrepQuery } from '../core/ripgrepArgs';
import { RgMatch, RipgrepJsonParser } from '../core/ripgrepParser';

export interface SearchSummary {
  matchCount: number;
  fileCount: number;
  limitHit: boolean;
  cancelled: boolean;
  error?: string;
}

export interface SearchCallbacks {
  /** Called with batches of matches (throttled). */
  onMatches(matches: RgMatch[]): void;
}

const FLUSH_MS = 40;

/** Run a text search with ripgrep, streaming results until done, cancelled or `maxMatches` reached. */
export function runTextSearch(
  rgPath: string,
  query: RipgrepQuery,
  ctx: RipgrepContext,
  cb: SearchCallbacks,
  signal: AbortSignal,
  maxMatches: number,
): Promise<SearchSummary> {
  return new Promise((resolve) => {
    const summary: SearchSummary = { matchCount: 0, fileCount: 0, limitHit: false, cancelled: false };
    if (!query.query || ctx.paths.length === 0) return resolve(summary);
    const files = new Set<string>();
    const parser = new RipgrepJsonParser();
    let pending: RgMatch[] = [];
    let timer: NodeJS.Timeout | undefined;
    let stderr = '';
    let finished = false;

    // rgPath is the ripgrep binary found by locateRipgrep; args are an array and no shell is used.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(rgPath, buildSearchArgs(query, ctx), { stdio: ['ignore', 'pipe', 'pipe'] });

    const flush = () => {
      timer = undefined;
      if (pending.length && !summary.cancelled) cb.onMatches(pending);
      pending = [];
    };
    const accept = (matches: RgMatch[]) => {
      for (const m of matches) {
        if (summary.limitHit) break;
        if (summary.matchCount >= maxMatches) {
          summary.limitHit = true;
          child.kill();
          break;
        }
        summary.matchCount += Math.max(1, m.ranges.length);
        files.add(m.file);
        pending.push(m);
      }
      if (pending.length && !timer) timer = setTimeout(flush, FLUSH_MS);
    };
    const finish = () => {
      if (finished) return;
      finished = true;
      if (timer) clearTimeout(timer);
      if (!summary.cancelled) {
        accept(parser.end());
        flush();
      }
      summary.fileCount = files.size;
      signal.removeEventListener('abort', onAbort);
      resolve(summary);
    };
    const onAbort = () => {
      summary.cancelled = true;
      child.kill();
    };
    if (signal.aborted) onAbort();
    signal.addEventListener('abort', onAbort);

    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      if (!summary.cancelled && !summary.limitHit) accept(parser.push(chunk));
    });
    child.stderr.setEncoding('utf8');
    child.stderr.on('data', (chunk: string) => {
      if (stderr.length < 4000) stderr += chunk;
    });
    child.on('error', (err) => {
      summary.error = `Failed to run ripgrep: ${err.message}`;
      finish();
    });
    child.on('close', (code) => {
      // 0 = matches, 1 = no matches, 2 = error (may still have partial results, e.g. unreadable files).
      if (code === 2 && !summary.cancelled && !summary.limitHit && summary.matchCount === 0) {
        summary.error = cleanError(stderr);
      }
      finish();
    });
  });
}

export function cleanError(stderr: string): string {
  const lines = stderr.split('\n').map((l) => l.trim()).filter(Boolean);
  const regexError = lines.findIndex((l) => l.includes('regex parse error'));
  if (regexError !== -1) {
    const detail = lines.find((l) => l.startsWith('error:'));
    return detail ? `Invalid regex: ${detail.replace(/^error:\s*/, '')}` : 'Invalid regular expression';
  }
  return (lines[lines.length - 1] ?? 'ripgrep failed').replace(/^rg:\s*/, '');
}

/** List files (relative paths) below `cwd` with `rg --files`. */
export function listFiles(rgPath: string, cwd: string, ctx: Omit<RipgrepContext, 'paths'>, signal?: AbortSignal): Promise<string[]> {
  return new Promise((resolve, reject) => {
    // rgPath is the ripgrep binary found by locateRipgrep; args are an array and no shell is used.
    // nosemgrep: javascript.lang.security.detect-child-process.detect-child-process
    const child = spawn(rgPath, buildListFilesArgs({ ...ctx, paths: [] }), { cwd, stdio: ['ignore', 'pipe', 'ignore'] });
    const files: string[] = [];
    let rest = '';
    const onAbort = () => child.kill();
    signal?.addEventListener('abort', onAbort);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      const parts = (rest + chunk).split('\n');
      rest = parts.pop() ?? '';
      for (const p of parts) if (p) files.push(p);
    });
    child.on('error', reject);
    child.on('close', () => {
      signal?.removeEventListener('abort', onAbort);
      if (rest) files.push(rest);
      resolve(files);
    });
  });
}
