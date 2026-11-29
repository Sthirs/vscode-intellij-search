import * as assert from 'assert';
import * as vscode from 'vscode';
import type { TestApi } from '../../src/extension';
import type { SeToWebview } from '../../src/shared/protocol';
import { EXTENSION_ID, closeAllEditors, getApi, recorder, waitFor, workspaceRoot, ws } from './helpers';

suite('Explorer', () => {
  let api: TestApi;

  suiteSetup(async () => {
    api = await getApi();
  });

  teardown(closeAllEditors);

  /** Runs Select Opened File with `revealInExplorer` recorded instead of executed. */
  async function selectOpenedFile(): Promise<unknown[][]> {
    const calls: unknown[][] = [];
    const original = api.deps.executeCommand;
    api.deps.executeCommand = async (...args: unknown[]) => void calls.push(args);
    try {
      await vscode.commands.executeCommand('intellijSearch.selectOpenedFile');
    } finally {
      api.deps.executeCommand = original;
    }
    return calls;
  }

  test('contributes the Select Opened File button, its keybinding and the icon theme', () => {
    const pkg = vscode.extensions.getExtension(EXTENSION_ID)!.packageJSON;
    const menu = pkg.contributes.menus['view/title'].find(
      (m: { command: string }) => m.command === 'intellijSearch.selectOpenedFile',
    );
    assert.deepStrictEqual(menu, {
      command: 'intellijSearch.selectOpenedFile',
      when: 'view == workbench.explorer.fileView',
      group: 'navigation',
    });
    const binding = pkg.contributes.keybindings.find(
      (b: { command: string }) => b.command === 'intellijSearch.selectOpenedFile',
    );
    assert.strictEqual(binding?.key, 'alt+shift+1');
    assert.strictEqual(pkg.contributes.iconThemes[0].id, 'intellij-new-ui');
  });

  test('Select Opened File reveals the active editor in the Explorer', async () => {
    const readme = vscode.Uri.file(ws('README.md'));
    await vscode.window.showTextDocument(readme);
    const calls = await selectOpenedFile();
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0][0], 'revealInExplorer');
    assert.strictEqual((calls[0][1] as vscode.Uri).fsPath, readme.fsPath);

    // And the real command runs without error.
    await vscode.commands.executeCommand('intellijSearch.selectOpenedFile');
  });

  test('Select Opened File does nothing without an open editor', async () => {
    await closeAllEditors();
    assert.deepStrictEqual(await selectOpenedFile(), []);
  });

  test('the IntelliJ New UI icon theme gives the workspace root the module icon', async () => {
    const config = vscode.workspace.getConfiguration('workbench');
    const previous = config.inspect<string>('iconTheme')?.globalValue;
    await config.update('iconTheme', 'intellij-new-ui', vscode.ConfigurationTarget.Global);
    try {
      await vscode.commands.executeCommand('intellijSearch.searchEverywhere');
      const panel = api.searchEverywhere();
      assert.ok(panel, 'panel should be open');
      try {
        const rec = recorder<SeToWebview>(panel);
        await panel.dispatch({ type: 'search', requestId: 1, query: 'workspace', everywhere: false });
        await panel.lastSearch;
        rec.dispose();
        const items = await waitFor(
          () => rec.of('results').find((r) => r.requestId === 1 && !r.indexing)?.items,
          'search results',
        );
        const root = items.find((i) => vscode.Uri.file(i.absPath).fsPath === vscode.Uri.file(workspaceRoot()).fsPath);
        assert.ok(root, 'root folder missing');
        assert.strictEqual(root.icon.kind, 'svg');
        assert.match((root.icon as { src: string }).src, /\/media\/icon-theme\/icons\/module(_dark)?\.svg$/);
      } finally {
        panel.dispose();
      }
    } finally {
      await config.update('iconTheme', previous, vscode.ConfigurationTarget.Global);
    }
  });
});
