import { parseFileMask } from './fileMask';

export interface RipgrepQuery {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  regex: boolean;
  mask: string | null;
}

export interface RipgrepContext {
  /** Absolute paths to search (directories or files). */
  paths: string[];
  /** Globs to exclude (from files.exclude / search.exclude), without the leading "!". */
  excludeGlobs?: string[];
  respectGitignore?: boolean;
  /** Directory scope without recursion. */
  maxDepth?: number;
}

/** Build argv for `rg --json` text search. */
export function buildSearchArgs(q: RipgrepQuery, ctx: RipgrepContext): string[] {
  const args = ['--json', '--no-config', '--hidden', '--no-require-git', '--max-filesize', '20M'];
  args.push(q.caseSensitive ? '--case-sensitive' : '--ignore-case');
  if (!q.regex) args.push('--fixed-strings');
  if (q.wholeWord) args.push('--word-regexp');
  if (q.query.includes('\n') || (q.regex && /\\n/.test(q.query))) args.push('--multiline');
  if (q.regex) args.push('--crlf');
  // Mask globs first: for ripgrep the last matching glob wins, so settings exclusions must come after.
  for (const glob of parseFileMask(q.mask)) args.push('-g', glob);
  args.push(...commonFilterArgs(ctx));
  if (ctx.maxDepth !== undefined) args.push('--max-depth', String(ctx.maxDepth));
  args.push('-e', q.query, '--', ...ctx.paths);
  return args;
}

/** Build argv for `rg --files` (file index). */
export function buildListFilesArgs(ctx: RipgrepContext): string[] {
  return ['--files', '--no-config', '--hidden', '--no-require-git', ...commonFilterArgs(ctx), '--', ...ctx.paths];
}

function commonFilterArgs(ctx: RipgrepContext): string[] {
  const args: string[] = [];
  if (ctx.respectGitignore === false) args.push('--no-ignore');
  args.push('-g', '!.git/');
  for (const glob of ctx.excludeGlobs ?? []) {
    args.push('-g', `!${glob}`);
  }
  return args;
}

/** Extract `true`-valued glob keys from a VS Code `files.exclude`-style object. */
/** Later settings override earlier ones for the same glob (`search.exclude` over `files.exclude`). */
export function excludeGlobsFromSettings(...settings: (Record<string, unknown> | undefined)[]): string[] {
  const merged: Record<string, unknown> = {};
  for (const setting of settings) Object.assign(merged, setting ?? {});
  return Object.entries(merged)
    .filter(([, value]) => value === true)
    .map(([glob]) => glob);
}
