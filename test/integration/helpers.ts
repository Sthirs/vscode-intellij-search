import * as assert from 'assert';
import * as path from 'path';
import * as vscode from 'vscode';
import type { TestApi } from '../../src/extension';

export const EXTENSION_ID = 'sthirs.intellij-search';

export async function getApi(): Promise<TestApi> {
  const ext = vscode.extensions.getExtension<{ __test: TestApi }>(EXTENSION_ID);
  assert.ok(ext, 'extension not found');
  const extensionExports = await ext.activate();
  return extensionExports.__test;
}

export function workspaceRoot(): string {
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder, 'no workspace folder');
  return folder.uri.fsPath;
}

export function ws(...parts: string[]): string {
  return path.join(workspaceRoot(), ...parts);
}

export async function waitFor<T>(fn: () => T | Promise<T>, what: string, timeoutMs = 8000): Promise<NonNullable<T>> {
  const start = Date.now();
  for (;;) {
    const v = await fn();
    if (v) return v as NonNullable<T>;
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

/** Collect every message a panel posts to its webview. */
export function recorder<T>(panel: { onDidPost: vscode.Event<T> }) {
  const messages: T[] = [];
  const sub = panel.onDidPost((m) => messages.push(m));
  return {
    messages,
    of: <K extends string>(type: K) => messages.filter((m) => (m as { type: string }).type === type) as Extract<T, { type: K }>[],
    dispose: () => sub.dispose(),
  };
}

export async function closeAllEditors(): Promise<void> {
  await vscode.commands.executeCommand('workbench.action.closeAllEditors');
}
