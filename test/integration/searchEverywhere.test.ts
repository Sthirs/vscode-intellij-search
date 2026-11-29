import * as assert from 'assert';
import { promises as fs } from 'fs';
import * as vscode from 'vscode';
import type { TestApi } from '../../src/extension';
import type { SearchEverywhereState, SearchItemView, SeToWebview } from '../../src/shared/protocol';
import type { SearchEverywherePanel } from '../../src/webview/SearchEverywherePanel';
import { closeAllEditors, getApi, recorder, waitFor, workspaceRoot, ws } from './helpers';

const posix = (p: string) => p.replace(/\\/g, '/');

suite('Search Everywhere', () => {
  let api: TestApi;
  let panel: SearchEverywherePanel;
  let requestId = 0;

  suiteSetup(async () => {
    api = await getApi();
    await fs.mkdir(ws('ignored'), { recursive: true });
    await fs.writeFile(ws('ignored', 'infra-secret.txt'), 'x\n');
    api.index.invalidate();
  });

  suiteTeardown(async () => {
    await fs.rm(ws('ignored'), { recursive: true, force: true });
    await fs.rm(ws('created'), { recursive: true, force: true });
  });

  setup(async () => {
    await closeAllEditors();
    await vscode.commands.executeCommand('intellijSearch.searchEverywhere');
    panel = api.searchEverywhere()!;
    assert.ok(panel, 'panel should be open');
  });

  teardown(() => panel?.dispose());

  async function search(query: string, everywhere = false): Promise<SearchItemView[]> {
    const rec = recorder<SeToWebview>(panel);
    const id = ++requestId;
    await panel.dispatch({ type: 'search', requestId: id, query, everywhere });
    await panel.lastSearch;
    rec.dispose();
    const final = rec.of('results').filter((r) => r.requestId === id && !r.indexing);
    assert.strictEqual(final.length, 1, 'expected one final result message');
    return final[0].items;
  }

  const rel = (item: SearchItemView) => posix(item.absPath).slice(posix(workspaceRoot()).length + 1);

  test('finds files and folders, best matches first', async () => {
    const items = await search('infrastructure');
    const names = items.map((i) => `${i.isFolder ? 'D' : 'F'} ${rel(i)}`);
    assert.deepStrictEqual(names.slice(0, 2), ['F home/infrastructure/infrastructure.yaml', 'D home/infrastructure']);
    const yaml = items[0];
    assert.strictEqual(yaml.name, 'infrastructure.yaml');
    assert.strictEqual(yaml.dir, 'home/infrastructure');
    assert.strictEqual(yaml.folderName, 'workspace');
    assert.deepStrictEqual(yaml.nameRanges, [[0, 14]]);
    assert.ok(['svg', 'font', 'codicon'].includes(yaml.icon.kind));
  });

  test('includes the workspace root folder', async () => {
    const items = await search('workspace');
    const root = items.find((i) => posix(i.absPath) === posix(workspaceRoot()));
    assert.ok(root, 'root folder missing');
    assert.ok(root.isFolder);
  });

  test('fuzzy word-start and path-fragment queries', async () => {
    const ipa = await search('ipa');
    assert.strictEqual(rel(ipa[0]), 'home/appsets/infra-prod-appset.yaml');
    const byPath = await search('argo/prod/cm');
    assert.strictEqual(rel(byPath[0]), 'home/infrastructure/system/argocd/overlays/production/argocd-cm.yaml');
    assert.ok(byPath[0].dirRanges.length > 0);
  });

  test('Project Files hides ignored files, All Places shows them', async () => {
    const project = await search('infra-secret');
    assert.strictEqual(project.length, 0);
    const all = await search('infra-secret', true);
    assert.deepStrictEqual(all.map(rel), ['ignored/infra-secret.txt']);
  });

  test('opening a file (with :line) opens it at that line and closes the popup', async () => {
    const items = await search('needle.ts');
    await panel.dispatch({ type: 'open', id: items[0].id, isFolder: false, split: false, query: 'needle.ts:3:14' });
    assert.ok(panel.isDisposed);
    const editor = vscode.window.activeTextEditor!;
    assert.strictEqual(posix(editor.document.uri.fsPath), posix(ws('src', 'needle.ts')));
    assert.strictEqual(editor.selection.active.line, 2);
    assert.strictEqual(editor.selection.active.character, 13);
  });

  test('opening in a right split uses the side column', async () => {
    await vscode.window.showTextDocument(vscode.Uri.file(ws('README.md')));
    panel.dispose();
    await vscode.commands.executeCommand('intellijSearch.searchEverywhere');
    panel = api.searchEverywhere()!;
    const items = await search('guide.md');
    await panel.dispatch({ type: 'open', id: items[0].id, isFolder: false, split: true, query: 'guide.md' });
    const editor = vscode.window.activeTextEditor!;
    assert.strictEqual(posix(editor.document.uri.fsPath), posix(ws('docs', 'guide.md')));
    assert.strictEqual(editor.viewColumn, vscode.ViewColumn.Two);
  });

  test('opening a folder reveals it in the Explorer', async () => {
    const calls: unknown[][] = [];
    const original = api.deps.executeCommand;
    api.deps.executeCommand = async (...args: unknown[]) => void calls.push(args);
    try {
      const items = await search('argocd');
      const folder = items.find((i) => i.isFolder)!;
      await panel.dispatch({ type: 'open', id: folder.id, isFolder: true, split: false, query: 'argocd' });
    } finally {
      api.deps.executeCommand = original;
    }
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0][0], 'revealInExplorer');
    assert.strictEqual(posix((calls[0][1] as vscode.Uri).fsPath), posix(ws('home', 'infrastructure', 'system', 'argocd')));
    assert.ok(panel.isDisposed);
  });

  test('revealInExplorer really runs for folders', async () => {
    const items = await search('deeper');
    await panel.dispatch({ type: 'open', id: items[0].id, isFolder: true, split: false, query: 'deeper' });
    assert.ok(panel.isDisposed);
  });

  test('empty query lists recently opened files', async () => {
    panel.dispose();
    await vscode.window.showTextDocument(vscode.Uri.file(ws('docs', 'guide.md')));
    await vscode.window.showTextDocument(vscode.Uri.file(ws('README.md')));
    await vscode.commands.executeCommand('intellijSearch.searchEverywhere');
    panel = api.searchEverywhere()!;
    const items = await search('');
    assert.deepStrictEqual(items.slice(0, 2).map(rel), ['README.md', 'docs/guide.md']);
  });

  test('drops the popup size saved by versions with a resizable popup', async () => {
    // The host stores the state as sent, like the state of an older version.
    const legacy = { query: 'readme', everywhere: false, pinned: false, size: { width: 640, height: 420 } };
    await panel.dispatch({ type: 'state', state: legacy as SearchEverywhereState });
    panel.dispose();
    await vscode.commands.executeCommand('intellijSearch.searchEverywhere');
    panel = api.searchEverywhere()!;
    const rec = recorder<SeToWebview>(panel);
    await panel.dispatch({ type: 'ready' });
    rec.dispose();
    assert.deepStrictEqual(rec.of('init')[0].state, { query: 'readme', everywhere: false, pinned: false });
    await panel.dispatch({ type: 'state', state: { query: '', everywhere: false, pinned: false } });
  });

  test('the index follows file creation and deletion', async () => {
    await search('x'); // make sure the project index is built
    await fs.mkdir(ws('created'), { recursive: true });
    await fs.writeFile(ws('created', 'brand-new-file.txt'), 'x\n');
    await waitFor(async () => {
      await api.index.whenIdle();
      return (await search('brand-new-file')).length > 0;
    }, 'new file to be indexed');
    await fs.rm(ws('created'), { recursive: true, force: true });
    await waitFor(async () => {
      await api.index.whenIdle();
      return (await search('brand-new-file')).length === 0;
    }, 'deleted file to leave the index');
  });

  const popupTabs = () =>
    vscode.window.tabGroups.all
      .flatMap((g) => g.tabs)
      .filter((t) => t.input instanceof vscode.TabInputWebview && /intellijSearch\.(searchEverywhere|findInFiles)/.test(t.input.viewType));

  // The tab model updates asynchronously: wait for a popup tab, then let any extra one appear.
  const settledPopupTabs = async () => {
    await waitFor(() => popupTabs().length > 0, 'a popup tab');
    await new Promise((r) => setTimeout(r, 200));
    return popupTabs().length;
  };

  test('popup commands issued while Search Everywhere is opening leave one popup', async () => {
    panel.dispose();
    await Promise.all([
      vscode.commands.executeCommand('intellijSearch.searchEverywhere'),
      vscode.commands.executeCommand('intellijSearch.searchEverywhere'),
    ]);
    assert.strictEqual(await settledPopupTabs(), 1);
    panel = api.searchEverywhere()!;
    panel.dispose();
    await Promise.all([
      vscode.commands.executeCommand('intellijSearch.searchEverywhere'),
      vscode.commands.executeCommand('intellijSearch.findInFiles'),
    ]);
    assert.strictEqual(await settledPopupTabs(), 1);
    api.searchEverywhere()?.dispose();
    api.findInFiles()?.dispose();
  });

  test('opening Find in Files closes Search Everywhere', async () => {
    await vscode.commands.executeCommand('intellijSearch.findInFiles');
    assert.ok(panel.isDisposed);
    api.findInFiles()?.dispose();
  });
});
