import * as vscode from 'vscode';
import { excludeGlobsFromSettings } from '../core/ripgrepArgs';

export interface IntellijSearchConfig {
  maxResults: number;
  ripgrepPath: string;
  respectGitignore: boolean;
  closeOnFocusLoss: boolean;
}

export function readConfig(): IntellijSearchConfig {
  const c = vscode.workspace.getConfiguration('intellijSearch');
  return {
    maxResults: c.get<number>('maxResults', 2000),
    ripgrepPath: c.get<string>('ripgrepPath', ''),
    respectGitignore: c.get<boolean>('respectGitignore', true),
    closeOnFocusLoss: c.get<boolean>('closeOnFocusLoss', true),
  };
}

/** Globs from `files.exclude` + `search.exclude` (only `true` entries). */
export function readExcludeGlobs(scope?: vscode.Uri): string[] {
  const files = vscode.workspace.getConfiguration('files', scope).get<Record<string, unknown>>('exclude');
  const search = vscode.workspace.getConfiguration('search', scope).get<Record<string, unknown>>('exclude');
  return excludeGlobsFromSettings(files, search);
}

export function affectsIndex(e: vscode.ConfigurationChangeEvent): boolean {
  return (
    e.affectsConfiguration('files.exclude') ||
    e.affectsConfiguration('search.exclude') ||
    e.affectsConfiguration('intellijSearch.respectGitignore') ||
    e.affectsConfiguration('intellijSearch.ripgrepPath')
  );
}
