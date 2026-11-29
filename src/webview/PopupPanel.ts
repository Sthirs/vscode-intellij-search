import { randomBytes } from 'crypto';
import * as vscode from 'vscode';
import { readConfig } from '../services/config';

export interface HostDeps {
  executeCommand: (command: string, ...args: unknown[]) => Thenable<unknown>;
}

export interface PopupOptions {
  extensionUri: vscode.Uri;
  viewType: string;
  title: string;
  /** Bundle name in dist/webview (without extension). */
  bundle: string;
  extraRoots?: vscode.Uri[];
}

/**
 * Base class for the IntelliJ-style popups: a webview panel in the active editor
 * group that behaves like a modal popup (Esc / focus loss / selection close it).
 */
export abstract class PopupPanel<ToHost extends { type: string }, ToWebview> implements vscode.Disposable {
  protected readonly panel: vscode.WebviewPanel;
  protected pinned = false;
  /** While true, focus loss doesn't close the popup (e.g. a folder picker is open). */
  protected suppressFocusLoss = false;
  private disposed = false;
  private focusLossTimer: NodeJS.Timeout | undefined;
  private readonly disposeEmitter = new vscode.EventEmitter<void>();
  private readonly postEmitter = new vscode.EventEmitter<ToWebview>();
  protected readonly disposables: vscode.Disposable[] = [];
  readonly onDidDispose = this.disposeEmitter.event;
  /** Fires for every message posted to the webview (used by tests). */
  readonly onDidPost = this.postEmitter.event;

  constructor(protected readonly opts: PopupOptions) {
    this.panel = vscode.window.createWebviewPanel(
      opts.viewType,
      opts.title,
      { viewColumn: vscode.ViewColumn.Active, preserveFocus: false },
      {
        enableScripts: true,
        retainContextWhenHidden: true,
        localResourceRoots: [vscode.Uri.joinPath(opts.extensionUri, 'dist'), ...(opts.extraRoots ?? [])],
      },
    );
    this.panel.iconPath = vscode.Uri.joinPath(opts.extensionUri, 'media', 'search.svg');
    this.panel.webview.html = this.html();
    this.disposables.push(
      this.panel.webview.onDidReceiveMessage((msg: ToHost) => void this.dispatch(msg)),
      this.panel.onDidDispose(() => this.dispose()),
    );
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  get viewColumn(): vscode.ViewColumn | undefined {
    return this.panel.viewColumn;
  }

  reveal(): void {
    this.panel.reveal(undefined, false);
  }

  post(msg: ToWebview): void {
    if (this.disposed) return;
    this.postEmitter.fire(msg);
    void this.panel.webview.postMessage(msg);
  }

  /** Entry point for webview messages; public so tests can drive the panel. */
  async dispatch(msg: ToHost): Promise<void> {
    try {
      switch (msg.type) {
        case 'close':
          this.dispose();
          return;
        case 'focusLost':
          this.onFocusLost();
          return;
        case 'focusRegained':
          this.cancelFocusLoss();
          return;
        default:
          await this.handle(msg);
      }
    } catch (err) {
      console.error('[intellij-search]', err);
      void vscode.window.showErrorMessage(`IntelliJ Search: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  protected abstract handle(msg: ToHost): Promise<void> | void;

  private onFocusLost(): void {
    if (this.pinned || this.suppressFocusLoss || !readConfig().closeOnFocusLoss) return;
    // Ignore focus loss caused by switching to another OS window (alt-tab, native dialogs),
    // and cancel it when focus returns to the popup in time (`focusRegained`).
    this.cancelFocusLoss();
    this.focusLossTimer = setTimeout(() => {
      this.focusLossTimer = undefined;
      if (!this.disposed && vscode.window.state.focused && !this.pinned && !this.suppressFocusLoss) this.dispose();
    }, 150);
  }

  private cancelFocusLoss(): void {
    if (this.focusLossTimer) clearTimeout(this.focusLossTimer);
    this.focusLossTimer = undefined;
  }

  private html(): string {
    const webview = this.panel.webview;
    const nonce = randomBytes(16).toString('base64');
    const base = vscode.Uri.joinPath(this.opts.extensionUri, 'dist', 'webview');
    const script = webview.asWebviewUri(vscode.Uri.joinPath(base, `${this.opts.bundle}.js`));
    const style = webview.asWebviewUri(vscode.Uri.joinPath(base, `${this.opts.bundle}.css`));
    const csp = [
      "default-src 'none'",
      `img-src ${webview.cspSource} data:`,
      `font-src ${webview.cspSource} data:`,
      `style-src ${webview.cspSource} 'unsafe-inline'`,
      `script-src 'nonce-${nonce}'`,
    ].join('; ');
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<link rel="stylesheet" href="${style}">
<title>${this.opts.title}</title>
</head>
<body>
<div id="root"></div>
<script nonce="${nonce}" src="${script}"></script>
</body>
</html>`;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.cancelFocusLoss();
    this.disposeEmitter.fire();
    for (const d of this.disposables) d.dispose();
    this.panel.dispose();
    this.disposeEmitter.dispose();
    this.postEmitter.dispose();
  }
}
