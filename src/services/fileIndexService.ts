import * as path from 'path';
import * as vscode from 'vscode';
import { FileIndex } from '../core/fileIndex';
import { affectsIndex, readConfig, readExcludeGlobs } from './config';
import { getRipgrepPath } from './ripgrep';
import { listFiles } from './ripgrepRunner';

type Mode = 'project' | 'everywhere';

const REBUILD_DELAY_MS = 400;

/**
 * Keeps two lazily built file indexes: "project" (respects .gitignore and excludes)
 * and "everywhere" (all files except .git). Deletions are applied immediately,
 * creations trigger a debounced rebuild so ignore rules stay correct.
 */
export class FileIndexService implements vscode.Disposable {
  private readonly builds = new Map<Mode, Promise<FileIndex>>();
  private readonly ready = new Map<Mode, FileIndex>();
  private readonly disposables: vscode.Disposable[] = [];
  private rebuildTimer: NodeJS.Timeout | undefined;
  private pendingRebuild: Promise<void> | undefined;
  private resolvePending: (() => void) | undefined;
  /** Token of the newest build per mode; only that build may publish. Cleared by `invalidate()`. */
  private readonly latestBuild = new Map<Mode, number>();
  private buildSeq = 0;

  constructor() {
    const watcher = vscode.workspace.createFileSystemWatcher('**/*');
    this.disposables.push(
      watcher,
      watcher.onDidCreate(() => this.scheduleRebuild()),
      watcher.onDidDelete((uri) => this.onDelete(uri)),
      vscode.workspace.onDidChangeWorkspaceFolders(() => this.invalidate()),
      vscode.workspace.onDidChangeConfiguration((e) => {
        if (affectsIndex(e)) this.invalidate();
      }),
    );
  }

  /** Returns the index if already built (no waiting). */
  peek(everywhere: boolean): FileIndex | undefined {
    return this.ready.get(everywhere ? 'everywhere' : 'project');
  }

  getIndex(everywhere: boolean): Promise<FileIndex> {
    const mode: Mode = everywhere ? 'everywhere' : 'project';
    let build = this.builds.get(mode);
    if (!build) {
      build = this.startBuild(mode);
    }
    return build;
  }

  private startBuild(mode: Mode): Promise<FileIndex> {
    const token = ++this.buildSeq;
    this.latestBuild.set(mode, token);
    const build = this.build(mode, token);
    this.builds.set(mode, build);
    build.catch(() => {
      if (this.builds.get(mode) === build) this.builds.delete(mode);
    });
    return build;
  }

  /** Resolves once any scheduled rebuild has finished (used by tests). */
  async whenIdle(): Promise<void> {
    while (this.pendingRebuild) await this.pendingRebuild;
    await Promise.all([...this.builds.values()].map((b) => b.catch(() => undefined)));
  }

  private async build(mode: Mode, token: number): Promise<FileIndex> {
    const rg = getRipgrepPath();
    const cfg = readConfig();
    const index = new FileIndex();
    const folders = vscode.workspace.workspaceFolders ?? [];
    await Promise.all(
      folders
        .filter((f) => f.uri.scheme === 'file')
        .map(async (folder) => {
          const ctx =
            mode === 'project'
              ? { respectGitignore: cfg.respectGitignore, excludeGlobs: readExcludeGlobs(folder.uri) }
              : { respectGitignore: false, excludeGlobs: [] };
          const files = await listFiles(rg, folder.uri.fsPath, ctx);
          index.setRoot(toPosix(folder.uri.fsPath), folder.name, files);
        }),
    );
    // A newer build or an invalidation (config / folder change) supersedes this one: don't publish it.
    if (this.latestBuild.get(mode) === token) this.ready.set(mode, index);
    return index;
  }

  private onDelete(uri: vscode.Uri): void {
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (!folder) return;
    const rel = toPosix(path.relative(folder.uri.fsPath, uri.fsPath));
    for (const index of this.ready.values()) index.remove(toPosix(folder.uri.fsPath), rel);
  }

  private scheduleRebuild(): void {
    if (!this.pendingRebuild) {
      this.pendingRebuild = new Promise((resolve) => (this.resolvePending = resolve));
    }
    if (this.rebuildTimer) clearTimeout(this.rebuildTimer);
    this.rebuildTimer = setTimeout(() => void this.rebuild(), REBUILD_DELAY_MS);
  }

  private async rebuild(): Promise<void> {
    this.rebuildTimer = undefined;
    // Ready indexes and ones still building: a build that started before the change may miss it.
    const modes = new Set<Mode>([...this.ready.keys(), ...this.builds.keys()]);
    for (const mode of modes) {
      // Keep serving the old index until the new one is ready.
      await this.startBuild(mode).catch(() => undefined);
    }
    const resolve = this.resolvePending;
    this.pendingRebuild = undefined;
    this.resolvePending = undefined;
    resolve?.();
  }

  invalidate(): void {
    this.builds.clear();
    this.ready.clear();
    this.latestBuild.clear();
  }

  dispose(): void {
    if (this.rebuildTimer) clearTimeout(this.rebuildTimer);
    this.resolvePending?.();
    for (const d of this.disposables) d.dispose();
  }
}

export function toPosix(p: string): string {
  return p.replace(/\\/g, '/');
}
