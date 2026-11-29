import { describe, expect, it } from 'vitest';
import { buildListFilesArgs, buildSearchArgs, excludeGlobsFromSettings } from '../../src/core/ripgrepArgs';

const base = { query: 'foo', caseSensitive: false, wholeWord: false, regex: false, mask: null };
const ctx = { paths: ['/ws'] };

const pairs = (args: string[], flag: string) => args.flatMap((a, i) => (a === flag ? [args[i + 1]] : []));

describe('buildSearchArgs', () => {
  it('defaults to case-insensitive fixed-string search with json output', () => {
    const args = buildSearchArgs(base, ctx);
    expect(args).toContain('--json');
    expect(args).toContain('--ignore-case');
    expect(args).toContain('--fixed-strings');
    expect(args).not.toContain('--word-regexp');
    expect(args.slice(-4)).toEqual(['-e', 'foo', '--', '/ws']);
  });

  it('maps toggles', () => {
    const args = buildSearchArgs({ ...base, caseSensitive: true, wholeWord: true, regex: true }, ctx);
    expect(args).toContain('--case-sensitive');
    expect(args).toContain('--word-regexp');
    expect(args).not.toContain('--fixed-strings');
  });

  it('enables multiline for queries containing newlines', () => {
    expect(buildSearchArgs({ ...base, query: 'a\nb' }, ctx)).toContain('--multiline');
    expect(buildSearchArgs(base, ctx)).not.toContain('--multiline');
  });

  it('enables multiline for regexes with a \\n escape, but not for fixed strings', () => {
    expect(buildSearchArgs({ ...base, regex: true, query: 'foo\\nbar' }, ctx)).toContain('--multiline');
    expect(buildSearchArgs({ ...base, query: 'foo\\nbar' }, ctx)).not.toContain('--multiline');
  });

  it('uses CRLF-aware line anchors for regexes only', () => {
    expect(buildSearchArgs({ ...base, regex: true }, ctx)).toContain('--crlf');
    expect(buildSearchArgs(base, ctx)).not.toContain('--crlf');
  });

  it('passes queries starting with a dash safely', () => {
    const args = buildSearchArgs({ ...base, query: '--help' }, ctx);
    expect(args[args.indexOf('-e') + 1]).toBe('--help');
  });

  it('adds mask globs, excludes and .git exclusion', () => {
    const args = buildSearchArgs({ ...base, mask: '*.py, !*_test.py' }, { ...ctx, excludeGlobs: ['**/node_modules'] });
    expect(pairs(args, '-g')).toEqual(['*.py', '!*_test.py', '!.git/', '!**/node_modules']);
  });

  it('puts settings exclusions after mask globs so they win', () => {
    const args = buildSearchArgs({ ...base, mask: '*.ts' }, { ...ctx, excludeGlobs: ['**/*.test.ts'] });
    expect(pairs(args, '-g')).toEqual(['*.ts', '!.git/', '!**/*.test.ts']);
  });

  it('handles gitignore and depth', () => {
    const args = buildSearchArgs(base, { ...ctx, respectGitignore: false, maxDepth: 1 });
    expect(args).toContain('--no-ignore');
    expect(pairs(args, '--max-depth')).toEqual(['1']);
  });

  it('passes multiple paths', () => {
    expect(buildSearchArgs(base, { paths: ['/a', '/b c'] }).slice(-2)).toEqual(['/a', '/b c']);
  });
});

describe('buildListFilesArgs', () => {
  it('lists hidden files and respects excludes', () => {
    const args = buildListFilesArgs({ paths: ['/ws'], excludeGlobs: ['**/dist'] });
    expect(args[0]).toBe('--files');
    expect(args).toContain('--hidden');
    expect(pairs(args, '-g')).toEqual(['!.git/', '!**/dist']);
    expect(args.slice(-2)).toEqual(['--', '/ws']);
  });
});

describe('excludeGlobsFromSettings', () => {
  it('collects only true values, deduplicated', () => {
    expect(
      excludeGlobsFromSettings({ '**/.git': true, '**/x': false, '**/y': { when: '$(basename).ts' } }, { '**/.git': true, '**/z': true }, undefined),
    ).toEqual(['**/.git', '**/z']);
  });

  it('lets a later setting re-include a glob excluded by an earlier one', () => {
    expect(excludeGlobsFromSettings({ '**/generated': true, '**/a': true }, { '**/generated': false })).toEqual(['**/a']);
  });
});
