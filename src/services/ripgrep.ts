import * as vscode from 'vscode';
import { readConfig } from './config';
import { locateRipgrep } from './rgLocator';

let cached: { configured: string; path: string | undefined } | undefined;

/** Path to ripgrep, or throws a user-facing error. */
export function getRipgrepPath(): string {
  const configured = readConfig().ripgrepPath;
  if (!cached || cached.configured !== configured) {
    cached = { configured, path: locateRipgrep({ appRoot: vscode.env.appRoot, configured }) };
  }
  if (!cached.path) {
    throw new Error('ripgrep not found. Set "intellijSearch.ripgrepPath" to a ripgrep binary.');
  }
  return cached.path;
}
