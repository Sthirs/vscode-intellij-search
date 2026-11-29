import * as vscode from 'vscode';
import { FileIndexService } from './services/fileIndexService';
import { PreviewHighlighter } from './services/highlighter';
import { IconThemeService } from './services/iconThemeService';
import { RecentFiles } from './services/recentFiles';
import { getRipgrepPath } from './services/ripgrep';
import { FindInFilesPanel } from './webview/FindInFilesPanel';
import type { HostDeps } from './webview/PopupPanel';
import { SearchEverywherePanel } from './webview/SearchEverywherePanel';

export interface TestApi {
  deps: HostDeps;
  index: FileIndexService;
  findInFiles(): FindInFilesPanel | undefined;
  searchEverywhere(): SearchEverywherePanel | undefined;
  ripgrepPath(): string;
}

export function activate(context: vscode.ExtensionContext): { __test: TestApi } {
  const deps: HostDeps = { executeCommand: (cmd, ...args) => vscode.commands.executeCommand(cmd, ...args) };
  const index = new FileIndexService();
  const icons = new IconThemeService();
  const recent = new RecentFiles(context.workspaceState);
  const highlighter = new PreviewHighlighter((name) => icons.languageLookup().languageFor(name));
  context.subscriptions.push(index, icons, recent, highlighter);

  let lastEditor: vscode.TextEditor | undefined = vscode.window.activeTextEditor;
  context.subscriptions.push(
    vscode.window.onDidChangeActiveTextEditor((e) => {
      if (e) lastEditor = e;
    }),
  );

  let find: FindInFilesPanel | undefined;
  let everywhere: SearchEverywherePanel | undefined;
  // Every popup command bumps this, so a Search Everywhere creation still awaiting its icon roots
  // can tell it was superseded (at most one popup is open at a time).
  let popupGeneration = 0;
  let deactivated = false;

  // Warm the project index in the background so the first Ctrl+Shift+N is instant.
  if (vscode.workspace.workspaceFolders?.length) {
    setTimeout(() => void index.getIndex(false).catch(() => undefined), 1500);
  }

  context.subscriptions.push(
    vscode.commands.registerCommand('intellijSearch.findInFiles', () => {
      popupGeneration++;
      const selection = selectedText(vscode.window.activeTextEditor);
      if (find && !find.isDisposed) {
        find.reopen(selection);
        return;
      }
      everywhere?.dispose();
      find = new FindInFilesPanel(
        context.extensionUri,
        { memento: context.workspaceState, highlighter, deps, lastEditor: () => lastEditor },
        selection,
      );
    }),
    vscode.commands.registerCommand('intellijSearch.searchEverywhere', async () => {
      const generation = ++popupGeneration;
      if (everywhere && !everywhere.isDisposed) {
        everywhere.reopen();
        return;
      }
      find?.dispose();
      const roots = await icons.resourceRoots();
      if (generation !== popupGeneration || deactivated) return; // superseded by a later popup command
      everywhere = new SearchEverywherePanel(
        context.extensionUri,
        { memento: context.workspaceState, index, icons, recent, deps },
        roots,
      );
    }),
    vscode.commands.registerCommand('intellijSearch.selectOpenedFile', async () => {
      const uri = activeResource();
      if (uri) await deps.executeCommand('revealInExplorer', uri);
    }),
    { dispose: () => ((deactivated = true), find?.dispose(), everywhere?.dispose()) },
  );

  return {
    __test: {
      deps,
      index,
      findInFiles: () => (find && !find.isDisposed ? find : undefined),
      searchEverywhere: () => (everywhere && !everywhere.isDisposed ? everywhere : undefined),
      ripgrepPath: getRipgrepPath,
    },
  };
}

/** Single-line, non-empty selection → initial Find in Files query (like IntelliJ). */
function selectedText(editor: vscode.TextEditor | undefined): string | undefined {
  if (!editor || editor.selection.isEmpty) return undefined;
  const text = editor.document.getText(editor.selection);
  return text.includes('\n') || text.length > 500 ? undefined : text;
}

/** The resource of the active editor tab, including non-text editors (images, notebooks, diffs). */
function activeResource(): vscode.Uri | undefined {
  const editorUri = vscode.window.activeTextEditor?.document.uri;
  if (editorUri && editorUri.scheme !== 'output') return editorUri;
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  if (
    input instanceof vscode.TabInputText ||
    input instanceof vscode.TabInputCustom ||
    input instanceof vscode.TabInputNotebook
  ) {
    return input.uri;
  }
  if (input instanceof vscode.TabInputTextDiff || input instanceof vscode.TabInputNotebookDiff) return input.modified;
  return undefined;
}

export function deactivate(): void {}
