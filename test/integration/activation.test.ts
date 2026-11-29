import * as assert from 'assert';
import { existsSync } from 'fs';
import * as vscode from 'vscode';
import { EXTENSION_ID, getApi } from './helpers';

suite('Activation', () => {
  test('registers the commands', async () => {
    await getApi();
    const commands = await vscode.commands.getCommands(true);
    assert.ok(commands.includes('intellijSearch.findInFiles'));
    assert.ok(commands.includes('intellijSearch.searchEverywhere'));
  });

  test('contributes IntelliJ keybindings and moves the command palette', () => {
    const pkg = vscode.extensions.getExtension(EXTENSION_ID)!.packageJSON;
    const bindings: { command: string; key: string }[] = pkg.contributes.keybindings;
    const find = (command: string) => bindings.find((b) => b.command === command)?.key;
    assert.strictEqual(find('intellijSearch.findInFiles'), 'ctrl+shift+f');
    assert.strictEqual(find('intellijSearch.searchEverywhere'), 'ctrl+shift+n');
    assert.strictEqual(find('workbench.action.showCommands'), 'ctrl+shift+a');
  });

  test('finds the ripgrep bundled with VS Code', async () => {
    const api = await getApi();
    const rg = api.ripgrepPath();
    assert.ok(existsSync(rg), rg);
    assert.ok(rg.startsWith(vscode.env.appRoot) || process.env.PATH?.split(':').some((p) => rg.startsWith(p)), rg);
  });
});
