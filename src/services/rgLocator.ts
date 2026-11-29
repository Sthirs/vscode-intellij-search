import { existsSync } from 'fs';
import * as path from 'path';

export interface LocateOptions {
  /** `vscode.env.appRoot`. */
  appRoot: string;
  /** User setting `intellijSearch.ripgrepPath`. */
  configured?: string;
  platform?: NodeJS.Platform;
  arch?: string;
  /** `process.env.PATH`. */
  envPath?: string;
  exists?: (p: string) => boolean;
}

/** Candidate locations of ripgrep, most preferred first. */
export function ripgrepCandidates(o: LocateOptions): string[] {
  const platform = o.platform ?? process.platform;
  const arch = o.arch ?? process.arch;
  const exe = platform === 'win32' ? 'rg.exe' : 'rg';
  const out: string[] = [];
  if (o.configured) out.push(o.configured);
  for (const modules of ['node_modules.asar.unpacked', 'node_modules']) {
    out.push(path.join(o.appRoot, modules, '@vscode', 'ripgrep', 'bin', exe));
    out.push(path.join(o.appRoot, modules, '@vscode', 'ripgrep-universal', 'bin', `${platform}-${arch}`, exe));
  }
  const sep = platform === 'win32' ? ';' : ':';
  for (const dir of (o.envPath ?? process.env.PATH ?? '').split(sep)) {
    if (dir) out.push(path.join(dir, exe));
  }
  return out;
}

export function locateRipgrep(o: LocateOptions): string | undefined {
  const exists = o.exists ?? existsSync;
  return ripgrepCandidates(o).find((p) => exists(p));
}
