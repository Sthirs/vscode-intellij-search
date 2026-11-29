import * as vscode from 'vscode';
import type { IndexEntry } from '../core/fileIndex';
import { parseQuery } from '../core/queryParser';
import { rankCandidates } from '../core/ranker';
import type { FileIndexService } from '../services/fileIndexService';
import type { IconThemeService } from '../services/iconThemeService';
import type { RecentFiles } from '../services/recentFiles';
import type { SearchEverywhereState, SearchItemView, SeToHost, SeToWebview } from '../shared/protocol';
import { defaultSearchEverywhereState } from '../shared/defaults';
import { HostDeps, PopupPanel } from './PopupPanel';

const STATE_KEY = 'intellijSearch.everywhere.state';
const LIMIT = 100;

export interface SearchEverywhereContext {
  memento: vscode.Memento;
  index: FileIndexService;
  icons: IconThemeService;
  recent: RecentFiles;
  deps: HostDeps;
}

export class SearchEverywherePanel extends PopupPanel<SeToHost, SeToWebview> {
  /** id → entry for the latest results, so `open` can resolve it. */
  private lastEntries = new Map<string, IndexEntry>();
  lastSearch: Promise<void> = Promise.resolve();
  private latestRequest = 0;

  constructor(extensionUri: vscode.Uri, private readonly ctx: SearchEverywhereContext, extraRoots: vscode.Uri[]) {
    super({
      extensionUri,
      viewType: 'intellijSearch.searchEverywhere',
      title: 'Search Everywhere',
      bundle: 'searchEverywhere',
      extraRoots,
    });
    this.pinned = this.loadState().pinned;
  }

  reopen(): void {
    this.reveal();
    this.post({ type: 'reopen' });
  }

  private loadState(): SearchEverywhereState {
    // `size` was saved by versions whose popup could be resized; it is dropped.
    const { size: _size, ...saved } = this.ctx.memento.get<Partial<SearchEverywhereState> & { size?: unknown }>(STATE_KEY) ?? {};
    return { ...defaultSearchEverywhereState(), ...saved };
  }

  protected async handle(msg: SeToHost): Promise<void> {
    switch (msg.type) {
      case 'ready':
        this.post({ type: 'init', state: this.loadState(), fonts: await this.ctx.icons.fonts(this.panel.webview) });
        return;
      case 'state':
        this.pinned = msg.state.pinned;
        await this.ctx.memento.update(STATE_KEY, msg.state);
        return;
      case 'search':
        this.lastSearch = this.search(msg.requestId, msg.query, msg.everywhere);
        return this.lastSearch;
      case 'open':
        return this.open(msg.id, msg.isFolder, msg.split, msg.query);
    }
  }

  private async search(requestId: number, query: string, everywhere: boolean): Promise<void> {
    this.latestRequest = requestId;
    let index = this.ctx.index.peek(everywhere);
    if (!index) {
      this.post({ type: 'results', requestId, items: [], indexing: true });
      index = await this.ctx.index.getIndex(everywhere);
      if (this.latestRequest !== requestId || this.isDisposed) return;
    }
    const { pattern } = parseQuery(query);
    const entries = index.entries();
    let ranked: { item: IndexEntry; nameRanges: [number, number][]; dirRanges: [number, number][] }[];
    if (!pattern.trim()) {
      const byId = new Map(entries.map((e) => [e.id, e]));
      ranked = this.ctx.recent
        .list()
        .map((p) => byId.get(p))
        .filter((e): e is IndexEntry => !!e)
        .slice(0, LIMIT)
        .map((item) => ({ item, nameRanges: [], dirRanges: [] }));
    } else {
      ranked = rankCandidates(entries, pattern, { limit: LIMIT, recent: this.ctx.recent.ranks() });
    }
    const loaded = await this.ctx.icons.load();
    const items: SearchItemView[] = ranked.map(({ item, nameRanges, dirRanges }) => ({
      id: item.id,
      name: item.name,
      dir: item.dir,
      absPath: item.id,
      isFolder: item.isFolder,
      folderName: item.rootName,
      nameRanges,
      // Root folders show their absolute path; path-fragment highlights only apply to relative dirs.
      dirRanges: item.isRoot ? [] : dirRanges,
      icon: this.ctx.icons.iconFor(loaded, this.panel.webview, item),
    }));
    this.lastEntries = new Map(ranked.map((r) => [r.item.id, r.item]));
    if (this.latestRequest !== requestId) return;
    this.post({ type: 'results', requestId, items, indexing: false });
  }

  private async open(id: string, isFolder: boolean, split: boolean, query: string): Promise<void> {
    const entry = this.lastEntries.get(id);
    const uri = vscode.Uri.file(entry?.id ?? id);
    this.dispose();
    if (isFolder) {
      await this.ctx.deps.executeCommand('revealInExplorer', uri);
      return;
    }
    const { line, column } = parseQuery(query);
    const options: vscode.TextDocumentShowOptions = {
      viewColumn: split ? vscode.ViewColumn.Beside : vscode.ViewColumn.Active,
      preview: false,
    };
    if (line !== undefined) {
      const pos = new vscode.Position(line - 1, (column ?? 1) - 1);
      options.selection = new vscode.Range(pos, pos);
    }
    await vscode.window.showTextDocument(uri, options);
  }
}
