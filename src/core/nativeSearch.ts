import type { FindOptions } from '../shared/protocol';
import { parseFileMask } from './fileMask';

export interface NativeScope {
  /** Absolute directories the search is limited to (module / directory scopes). */
  directories?: string[];
  recursive?: boolean;
  /** Absolute file paths (current-file scope). */
  files?: string[];
  onlyOpenEditors?: boolean;
}

export interface NativeSearchArgs {
  query: string;
  isRegex: boolean;
  isCaseSensitive: boolean;
  matchWholeWord: boolean;
  filesToInclude: string;
  filesToExclude: string;
  onlyOpenEditors: boolean;
  triggerSearch: true;
}

/** Map Find in Files options to the args of `workbench.action.findInFiles`. */
export function buildNativeSearchArgs(o: FindOptions, scope: NativeScope): NativeSearchArgs {
  const globs = parseFileMask(o.mask);
  const positive = globs.filter((g) => !g.startsWith('!'));
  const negative = globs.filter((g) => g.startsWith('!')).map((g) => g.slice(1));
  const recursive = scope.recursive !== false;
  const dirs = (scope.directories ?? []).map((d) => d.replace(/\\/g, '/').replace(/\/+$/, ''));

  let includes: string[];
  if (scope.files?.length) {
    includes = scope.files.map((f) => f.replace(/\\/g, '/'));
  } else if (dirs.length && positive.length) {
    includes = dirs.flatMap((d) => positive.map((g) => (recursive ? `${d}/**/${g}` : `${d}/${g}`)));
  } else if (dirs.length) {
    includes = dirs.map((d) => (recursive ? `${d}/**` : `${d}/*`));
  } else {
    includes = positive;
  }
  // VS Code extends include globs to their descendants (`<dir>/*` also matches `<dir>/sub/**`),
  // so a non-recursive directory scope must exclude the nested files explicitly.
  if (!scope.files?.length && dirs.length && !recursive) negative.push(...dirs.map((d) => `${d}/*/*`));
  return {
    query: o.query,
    isRegex: o.regex,
    isCaseSensitive: o.caseSensitive,
    matchWholeWord: o.wholeWord,
    filesToInclude: includes.join(', '),
    filesToExclude: negative.join(', '),
    onlyOpenEditors: scope.onlyOpenEditors === true,
    triggerSearch: true,
  };
}
