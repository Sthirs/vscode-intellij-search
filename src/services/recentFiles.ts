import * as vscode from 'vscode';

const KEY = 'intellijSearch.recentFiles';
const MAX = 50;

/** Most-recently-used files, persisted per workspace. */
export class RecentFiles implements vscode.Disposable {
  private items: string[];
  private readonly sub: vscode.Disposable;

  constructor(private readonly memento: vscode.Memento) {
    this.items = memento.get<string[]>(KEY, []);
    this.sub = vscode.window.onDidChangeActiveTextEditor((e) => {
      if (e?.document.uri.scheme === 'file') this.touch(e.document.uri.fsPath);
    });
    const active = vscode.window.activeTextEditor?.document.uri;
    if (active?.scheme === 'file') this.touch(active.fsPath);
  }

  touch(fsPath: string): void {
    const p = fsPath.replace(/\\/g, '/');
    this.items = [p, ...this.items.filter((x) => x !== p)].slice(0, MAX);
    void this.memento.update(KEY, this.items);
  }

  list(): readonly string[] {
    return this.items;
  }

  /** path → rank (0 = most recent). */
  ranks(): Map<string, number> {
    return new Map(this.items.map((p, i) => [p, i]));
  }

  dispose(): void {
    this.sub.dispose();
  }
}
