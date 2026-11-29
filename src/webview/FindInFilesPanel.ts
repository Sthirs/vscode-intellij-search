import * as path from 'path';
import * as vscode from 'vscode';
import { buildNativeSearchArgs, NativeScope } from '../core/nativeSearch';
import type { RipgrepContext } from '../core/ripgrepArgs';
import { clipLine, RgMatch } from '../core/ripgrepParser';
import { readConfig, readExcludeGlobs } from '../services/config';
import type { PreviewHighlighter } from '../services/highlighter';
import { getRipgrepPath } from '../services/ripgrep';
import { runTextSearch } from '../services/ripgrepRunner';
import { basename, dirname } from '../shared/pathFormat';
import { clampSplitRatio, defaultFindState } from '../shared/defaults';
import type { FindOptions, FindToHost, FindToWebview, FindUiState, TextMatchView } from '../shared/protocol';
import { HostDeps, PopupPanel } from './PopupPanel';

const STATE_KEY = 'intellijSearch.find.state';

export interface FindContext {
  memento: vscode.Memento;
  highlighter: PreviewHighlighter;
  deps: HostDeps;
  /** Last focused file editor (the panel steals focus, so it's tracked by the extension). */
  lastEditor: () => vscode.TextEditor | undefined;
}

export class FindInFilesPanel extends PopupPanel<FindToHost, FindToWebview> {
  private search: AbortController | undefined;
  private initialQuery: string | undefined;
  /** Resolves when the most recent search has finished (tests). */
  lastSearch: Promise<void> = Promise.resolve();

  constructor(extensionUri: vscode.Uri, private readonly ctx: FindContext, initialQuery?: string) {
    super({ extensionUri, viewType: 'intellijSearch.findInFiles', title: 'Find in Files', bundle: 'findInFiles' });
    this.initialQuery = initialQuery;
    this.pinned = this.loadState().pinned;
  }

  reopen(initialQuery?: string): void {
    this.reveal();
    this.post({ type: 'reopen', initialQuery });
  }

  private loadState(): FindUiState {
    const saved = this.ctx.memento.get<Partial<FindUiState>>(STATE_KEY);
    const def = defaultFindState();
    return {
      ...def,
      ...saved,
      options: { ...def.options, ...(saved?.options ?? {}) },
      splitRatio: clampSplitRatio(saved?.splitRatio ?? def.splitRatio),
    };
  }

  protected async handle(msg: FindToHost): Promise<void> {
    switch (msg.type) {
      case 'ready': {
        const folders = (vscode.workspace.workspaceFolders ?? []).map((f) => ({ name: f.name, path: f.uri.fsPath }));
        this.post({ type: 'init', state: this.loadState(), folders, initialQuery: this.initialQuery });
        return;
      }
      case 'state':
        this.pinned = msg.state.pinned;
        await this.ctx.memento.update(STATE_KEY, msg.state);
        return;
      case 'search':
        this.lastSearch = this.runSearch(msg.requestId, msg.options);
        return this.lastSearch;
      case 'preview':
        return this.preview(msg.requestId, msg.file, msg.line, msg.ranges);
      case 'open':
        return this.open(msg.file, msg.line, msg.column, msg.length);
      case 'openInFindWindow':
        return this.openInFindWindow(msg.options, msg.newTab);
      case 'pickDirectory':
        return this.pickDirectory();
    }
  }

  /** Resolve the scope into ripgrep paths. */
  resolveScope(options: FindOptions): Pick<RipgrepContext, 'paths' | 'maxDepth'> {
    const scope = options.scope;
    switch (scope.kind) {
      case 'project':
        return { paths: (vscode.workspace.workspaceFolders ?? []).filter((f) => f.uri.scheme === 'file').map((f) => f.uri.fsPath) };
      case 'module':
        return { paths: [scope.folder] };
      case 'directory':
        return { paths: scope.path ? [scope.path] : [], maxDepth: scope.recursive ? undefined : 1 };
      case 'scope':
        if (scope.which === 'currentFile') {
          const doc = this.ctx.lastEditor()?.document;
          return { paths: doc?.uri.scheme === 'file' ? [doc.uri.fsPath] : [] };
        }
        return { paths: openFilePaths() };
    }
  }

  private async runSearch(requestId: number, options: FindOptions): Promise<void> {
    this.search?.abort();
    const controller = new AbortController();
    this.search = controller;
    const cfg = readConfig();
    const scope = this.resolveScope(options);
    let first = true;
    const send = (matches: TextMatchView[], done: boolean, summary: { matchCount: number; fileCount: number; limitHit: boolean; error?: string }) => {
      this.post({ type: 'results', requestId, matches, reset: first, done, ...summary });
      first = false;
    };
    if (!options.query) {
      send([], true, { matchCount: 0, fileCount: 0, limitHit: false });
      return;
    }
    let rg: string;
    try {
      rg = getRipgrepPath();
    } catch (err) {
      send([], true, { matchCount: 0, fileCount: 0, limitHit: false, error: (err as Error).message });
      return;
    }
    let matchCount = 0;
    const files = new Set<string>();
    const summary = await runTextSearch(
      rg,
      options,
      { ...scope, respectGitignore: cfg.respectGitignore, excludeGlobs: readExcludeGlobs() },
      {
        onMatches: (batch) => {
          if (controller.signal.aborted) return;
          for (const m of batch) {
            matchCount += Math.max(1, m.ranges.length);
            files.add(m.file);
          }
          send(batch.map(toView), false, { matchCount, fileCount: files.size, limitHit: false });
        },
      },
      controller.signal,
      cfg.maxResults,
    );
    if (summary.cancelled) return;
    send([], true, summary);
    if (this.search === controller) this.search = undefined;
  }

  private async preview(requestId: number, file: string, line: number, ranges: [number, number][]): Promise<void> {
    const win = await this.ctx.highlighter.highlight(file, line);
    const folder = vscode.workspace.getWorkspaceFolder(vscode.Uri.file(file));
    this.post({
      type: 'preview',
      requestId,
      file,
      fileName: basename(file),
      dir: folder ? path.dirname(file) : dirname(file),
      startLine: win.startLine,
      lines: win.lines,
      focusLine: line,
      focusRanges: ranges,
      background: win.background,
      foreground: win.foreground,
    });
  }

  private async open(file: string, line: number, column: number, length: number): Promise<void> {
    this.dispose();
    const pos = new vscode.Position(Math.max(0, line - 1), column);
    await vscode.window.showTextDocument(vscode.Uri.file(file), {
      viewColumn: vscode.ViewColumn.Active,
      selection: new vscode.Range(pos, pos.translate(0, length)),
      preview: false,
    });
  }

  private async openInFindWindow(options: FindOptions, newTab: boolean): Promise<void> {
    const scope = options.scope;
    const native: NativeScope = {};
    if (scope.kind === 'module') native.directories = [scope.folder];
    if (scope.kind === 'directory') {
      native.directories = [scope.path];
      native.recursive = scope.recursive;
    }
    if (scope.kind === 'scope' && scope.which === 'openFiles') native.onlyOpenEditors = true;
    if (scope.kind === 'scope' && scope.which === 'currentFile') {
      native.files = this.resolveScope(options).paths;
      // An empty include would make VS Code search the whole workspace instead.
      if (!native.files.length) return;
    }
    const args = buildNativeSearchArgs(options, native);
    this.dispose();
    if (newTab) {
      const { isRegex, ...rest } = args;
      await this.ctx.deps.executeCommand('search.action.openNewEditor', { ...rest, isRegexp: isRegex, focusResults: true });
    } else {
      await this.ctx.deps.executeCommand('workbench.action.findInFiles', args);
    }
  }

  private async pickDirectory(): Promise<void> {
    this.suppressFocusLoss = true;
    try {
      const picked = await vscode.window.showOpenDialog({
        canSelectFiles: false,
        canSelectFolders: true,
        canSelectMany: false,
        defaultUri: vscode.workspace.workspaceFolders?.[0]?.uri,
        openLabel: 'Select Directory',
      });
      if (picked?.[0]) this.post({ type: 'directoryPicked', path: picked[0].fsPath });
    } finally {
      this.suppressFocusLoss = false;
      this.reveal();
    }
  }

  dispose(): void {
    this.search?.abort();
    super.dispose();
  }
}

function toView(m: RgMatch): TextMatchView {
  const uri = vscode.Uri.file(m.file);
  const { text, ranges } = clipLine(m.text, m.ranges);
  return {
    file: m.file,
    fileName: basename(m.file),
    relPath: vscode.workspace.asRelativePath(uri, false),
    line: m.line,
    column: m.ranges[0]?.[0] ?? 0,
    text,
    ranges,
    lineRanges: m.ranges,
  };
}

function openFilePaths(): string[] {
  const out = new Set<string>();
  for (const group of vscode.window.tabGroups.all) {
    for (const tab of group.tabs) {
      if (tab.input instanceof vscode.TabInputText && tab.input.uri.scheme === 'file') out.add(tab.input.uri.fsPath);
    }
  }
  return [...out];
}
