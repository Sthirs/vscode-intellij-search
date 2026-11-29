import * as assert from 'assert';
import { promises as fs } from 'fs';
import * as vscode from 'vscode';
import type { TestApi } from '../../src/extension';
import { defaultFindState } from '../../src/shared/defaults';
import type { FindOptions, FindToWebview, FindUiState, TextMatchView } from '../../src/shared/protocol';
import type { FindInFilesPanel } from '../../src/webview/FindInFilesPanel';
import { closeAllEditors, getApi, recorder, ws } from './helpers';

const base: FindOptions = { query: 'needle', caseSensitive: false, wholeWord: false, regex: false, mask: null, scope: { kind: 'project' } };

suite('Find in Files', () => {
  let api: TestApi;
  let panel: FindInFilesPanel;
  let requestId = 0;

  suiteSetup(async () => {
    api = await getApi();
    // Gitignored content must be created at runtime (it can't be committed).
    await fs.mkdir(ws('ignored'), { recursive: true });
    await fs.writeFile(ws('ignored', 'secret.txt'), 'needle in an ignored file\n');
  });

  suiteTeardown(async () => {
    await fs.rm(ws('ignored'), { recursive: true, force: true });
  });

  setup(async () => {
    await closeAllEditors();
    await vscode.commands.executeCommand('intellijSearch.findInFiles');
    panel = api.findInFiles()!;
    assert.ok(panel, 'panel should be open');
  });

  teardown(() => panel?.dispose());

  async function search(patch: Partial<FindOptions>) {
    const rec = recorder<FindToWebview>(panel);
    const id = ++requestId;
    await panel.dispatch({ type: 'search', requestId: id, options: { ...base, ...patch } });
    await panel.lastSearch;
    rec.dispose();
    const results = rec.of('results').filter((r) => r.requestId === id);
    const done = results.find((r) => r.done);
    assert.ok(done, 'search should finish');
    const matches: TextMatchView[] = results.flatMap((r) => r.matches);
    const files = [...new Set(matches.map((m) => m.relPath))].sort();
    return { matches, files, done };
  }

  test('finds case-insensitive matches across the project with counts', async () => {
    const { matches, files, done } = await search({});
    assert.deepStrictEqual(files, ['docs/guide.md', 'nested/deeper/deep.txt', 'nested/top.txt', 'src/needle.ts', 'src/unicode.txt']);
    const needleTs = matches.filter((m) => m.relPath === 'src/needle.ts');
    assert.deepStrictEqual(needleTs.map((m) => m.line), [1, 2, 3, 4, 5]);
    assert.strictEqual(done.fileCount, 5);
    assert.strictEqual(done.matchCount, matches.length);
  });

  test('excludes gitignored files and files.exclude', async () => {
    const { files } = await search({});
    assert.ok(!files.some((f) => f.startsWith('ignored/')), 'gitignored file found');
    assert.ok(!files.some((f) => f.startsWith('excluded-by-setting/')), 'files.exclude not applied');
  });

  test('match case', async () => {
    const { matches } = await search({ caseSensitive: true, query: 'Needle', scope: { kind: 'module', folder: ws() } });
    assert.deepStrictEqual(matches.map((m) => `${m.relPath}:${m.line}`), ['src/needle.ts:2']);
  });

  test('whole words', async () => {
    const { matches } = await search({ wholeWord: true, mask: '*.ts' });
    assert.deepStrictEqual(matches.map((m) => m.line), [1, 2, 5]);
  });

  test('regex', async () => {
    const { matches } = await search({ regex: true, query: 'needle_\\w', mask: '*.ts' });
    assert.deepStrictEqual(matches.map((m) => m.line), [4]);
  });

  test('reports invalid regexes', async () => {
    const { done } = await search({ regex: true, query: 'needle(' });
    assert.ok(done.error && /regex/i.test(done.error), done.error);
  });

  test('file mask', async () => {
    const { files } = await search({ mask: '*.md, *.txt, !deep.txt' });
    assert.deepStrictEqual(files, ['docs/guide.md', 'nested/top.txt', 'src/unicode.txt']);
  });

  test('directory scope, recursive and not', async () => {
    const recursive = await search({ scope: { kind: 'directory', path: ws('nested'), recursive: true } });
    assert.deepStrictEqual(recursive.files, ['nested/deeper/deep.txt', 'nested/top.txt']);
    const flat = await search({ scope: { kind: 'directory', path: ws('nested'), recursive: false } });
    assert.deepStrictEqual(flat.files, ['nested/top.txt']);
  });

  test('open files scope', async () => {
    panel.dispose();
    await vscode.window.showTextDocument(vscode.Uri.file(ws('docs', 'guide.md')));
    await vscode.commands.executeCommand('intellijSearch.findInFiles');
    panel = api.findInFiles()!;
    const { files } = await search({ scope: { kind: 'scope', which: 'openFiles' } });
    assert.deepStrictEqual(files, ['docs/guide.md']);
    const current = await search({ scope: { kind: 'scope', which: 'currentFile' } });
    assert.deepStrictEqual(current.files, ['docs/guide.md']);
  });

  test('UTF-16 ranges for multibyte lines', async () => {
    const { matches } = await search({ mask: 'unicode.txt' });
    const [m] = matches;
    assert.strictEqual(m.text.slice(m.ranges[0][0], m.ranges[0][1]), 'needle');
    assert.strictEqual(m.column, 'héllo wörld 🎉 '.length);
  });

  test('a new search cancels the previous one', async () => {
    const rec = recorder<FindToWebview>(panel);
    const first = ++requestId;
    const second = ++requestId;
    void panel.dispatch({ type: 'search', requestId: first, options: base });
    await panel.dispatch({ type: 'search', requestId: second, options: base });
    await panel.lastSearch;
    rec.dispose();
    const done = rec.of('results').filter((r) => r.done);
    assert.deepStrictEqual(done.map((r) => r.requestId), [second]);
  });

  test('preview returns highlighted lines around the match', async () => {
    const rec = recorder<FindToWebview>(panel);
    await panel.dispatch({ type: 'preview', requestId: 7, file: ws('src', 'needle.ts'), line: 2, ranges: [[13, 19]], column: 13 });
    rec.dispose();
    const [preview] = rec.of('preview');
    assert.ok(preview);
    assert.strictEqual(preview.startLine, 1);
    assert.strictEqual(preview.focusLine, 2);
    assert.strictEqual(preview.fileName, 'needle.ts');
    assert.strictEqual(preview.lines[1].map((t) => t.t).join(''), 'export const Needle = 2;');
    assert.ok(preview.lines[1].length > 1, 'line should be tokenized');
    assert.ok(preview.lines[1].some((t) => t.c), 'tokens should have colors');
  });

  test('open jumps to the match and closes the popup', async () => {
    await panel.dispatch({ type: 'open', file: ws('src', 'needle.ts'), line: 3, column: 13, length: 7 });
    assert.ok(panel.isDisposed);
    assert.strictEqual(api.findInFiles(), undefined);
    const editor = vscode.window.activeTextEditor!;
    assert.strictEqual(editor.document.uri.fsPath, ws('src', 'needle.ts'));
    assert.strictEqual(editor.selection.start.line, 2);
    assert.strictEqual(editor.selection.start.character, 13);
    assert.strictEqual(editor.document.getText(editor.selection), 'needles');
  });

  test('Open in Find Window maps options to the native search', async () => {
    const calls: unknown[][] = [];
    const original = api.deps.executeCommand;
    api.deps.executeCommand = async (...args: unknown[]) => void calls.push(args);
    try {
      await panel.dispatch({
        type: 'openInFindWindow',
        newTab: false,
        options: { ...base, regex: true, caseSensitive: true, mask: '*.ts', scope: { kind: 'directory', path: '/x/src', recursive: true } },
      });
    } finally {
      api.deps.executeCommand = original;
    }
    assert.strictEqual(calls.length, 1);
    assert.strictEqual(calls[0][0], 'workbench.action.findInFiles');
    assert.deepStrictEqual(calls[0][1], {
      query: 'needle',
      isRegex: true,
      isCaseSensitive: true,
      matchWholeWord: false,
      filesToInclude: '/x/src/**/*.ts',
      filesToExclude: '',
      onlyOpenEditors: false,
      triggerSearch: true,
    });
    assert.ok(panel.isDisposed);
  });

  test('Open in new tab uses a search editor', async () => {
    const calls: unknown[][] = [];
    const original = api.deps.executeCommand;
    api.deps.executeCommand = async (...args: unknown[]) => void calls.push(args);
    try {
      await panel.dispatch({ type: 'openInFindWindow', newTab: true, options: base });
    } finally {
      api.deps.executeCommand = original;
    }
    assert.strictEqual(calls[0][0], 'search.action.openNewEditor');
    assert.strictEqual((calls[0][1] as { isRegexp: boolean }).isRegexp, false);
  });

  test('Open in new tab keeps the Open Files restriction', async () => {
    const calls: unknown[][] = [];
    const original = api.deps.executeCommand;
    api.deps.executeCommand = async (...args: unknown[]) => void calls.push(args);
    try {
      await panel.dispatch({ type: 'openInFindWindow', newTab: true, options: { ...base, scope: { kind: 'scope', which: 'openFiles' } } });
    } finally {
      api.deps.executeCommand = original;
    }
    assert.strictEqual(calls[0][0], 'search.action.openNewEditor');
    assert.strictEqual((calls[0][1] as { onlyOpenEditors: boolean }).onlyOpenEditors, true);
  });

  test('Open in Find Window does nothing for Current File without a file on disk', async () => {
    panel.dispose();
    await vscode.window.showTextDocument(await vscode.workspace.openTextDocument({ content: 'untitled' }));
    await vscode.commands.executeCommand('intellijSearch.findInFiles');
    panel = api.findInFiles()!;
    const calls: unknown[][] = [];
    const original = api.deps.executeCommand;
    api.deps.executeCommand = async (...args: unknown[]) => void calls.push(args);
    try {
      await panel.dispatch({ type: 'openInFindWindow', newTab: false, options: { ...base, scope: { kind: 'scope', which: 'currentFile' } } });
    } finally {
      api.deps.executeCommand = original;
    }
    assert.strictEqual(calls.length, 0, 'must not fall back to a workspace-wide search');
    assert.ok(!panel.isDisposed);
    await vscode.commands.executeCommand('workbench.action.revertAndCloseActiveEditor');
  });

  test('focus returning to the popup cancels the focus-loss close', async () => {
    await panel.dispatch({ type: 'focusLost' });
    await panel.dispatch({ type: 'focusRegained' });
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(!panel.isDisposed);
  });

  test('re-running the command reuses the open popup', async () => {
    await vscode.commands.executeCommand('intellijSearch.findInFiles');
    assert.strictEqual(api.findInFiles(), panel);
  });

  async function reopenInit(): Promise<FindUiState> {
    panel.dispose();
    await vscode.commands.executeCommand('intellijSearch.findInFiles');
    panel = api.findInFiles()!;
    const rec = recorder<FindToWebview>(panel);
    await panel.dispatch({ type: 'ready' });
    rec.dispose();
    return rec.of('init')[0].state;
  }

  test('persists the results / preview split', async () => {
    await panel.dispatch({ type: 'state', state: { ...defaultFindState(), splitRatio: 0.65 } });
    assert.strictEqual((await reopenInit()).splitRatio, 0.65);
    await panel.dispatch({ type: 'state', state: defaultFindState() });
  });

  test('defaults the split for state saved without one, and clamps a bad one', async () => {
    const { splitRatio: _omit, ...legacy } = defaultFindState();
    await panel.dispatch({ type: 'state', state: legacy as FindUiState });
    assert.strictEqual((await reopenInit()).splitRatio, 0.4);
    await panel.dispatch({ type: 'state', state: { ...defaultFindState(), splitRatio: 7 } });
    assert.strictEqual((await reopenInit()).splitRatio, 0.9);
    await panel.dispatch({ type: 'state', state: defaultFindState() });
  });

  test('Escape (close message) disposes the panel', async () => {
    await panel.dispatch({ type: 'close' });
    assert.ok(panel.isDisposed);
  });
});
