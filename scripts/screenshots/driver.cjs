// ---------------------------------------------------------------------------
// Runs inside the VS Code extension host started by run.mjs (it is passed as
// `extensionTestsPath`, so VS Code calls `run()` and exits when it settles). The
// extension under test is the installed VSIX, not a development extension.
//
// The VS Code API sets the scene (open files, reveal them, open the popups) and
// the extension's test API tells when a popup has its results. Typing and the
// captures go through the Chrome DevTools Protocol of the window, because the
// popups are webviews that only see real input events.
// ---------------------------------------------------------------------------
const { writeFileSync } = require('node:fs');
const { join } = require('node:path');
const vscode = require('vscode');

const EXTENSION_ID = 'sthirs.intellij-search';
const OUT_DIR = process.env.SHOTS_OUT_DIR;
const PORT = process.env.SHOTS_CDP_PORT;

/** Size of the VS Code window, in CSS pixels. The title bar is cropped off the images. */
const WIDTH = 1440;
const HEIGHT = 1000;
/** A blank or truncated render must never reach the repo. */
const MIN_BYTES = 20_000;
/** The `check-added-large-files` pre-commit hook rejects anything above 500 KB. */
const MAX_BYTES = 500_000;
/** How long a CDP call may wait for its response. */
const CDP_TIMEOUT_MS = 30_000;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));

async function waitFor(fn, what, timeoutMs = 15_000) {
  const start = Date.now();
  for (;;) {
    const value = await fn();
    if (value) return value;
    if (Date.now() - start > timeoutMs) throw new Error(`Timed out waiting for ${what}`);
    await sleep(50);
  }
}

/** A minimal CDP client over Node's built-in WebSocket. */
async function connect(url) {
  const socket = new WebSocket(url);
  await new Promise((open, fail) => {
    socket.onopen = open;
    socket.onerror = () => fail(new Error(`Cannot connect to ${url}`));
  });
  let nextId = 0;
  const pending = new Map();
  let closed = null;
  /** Settles every outstanding call, so no caller waits on a dead connection. */
  const failAll = (error) => {
    closed ??= error;
    for (const call of pending.values()) {
      clearTimeout(call.timer);
      call.fail(error);
    }
    pending.clear();
  };
  socket.onclose = () => failAll(new Error(`CDP connection to ${url} closed`));
  socket.onerror = () => failAll(new Error(`CDP connection to ${url} failed`));
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    const call = pending.get(message.id);
    if (!call) return;
    pending.delete(message.id);
    clearTimeout(call.timer);
    if (message.error) call.fail(new Error(`${call.method}: ${message.error.message}`));
    else call.done(message.result);
  };
  return {
    send: (method, params = {}) =>
      new Promise((done, fail) => {
        if (closed) return fail(closed);
        const id = ++nextId;
        const timer = setTimeout(() => {
          pending.delete(id);
          fail(new Error(`${method}: no response in ${CDP_TIMEOUT_MS} ms`));
        }, CDP_TIMEOUT_MS);
        pending.set(id, { method, done, fail, timer });
        socket.send(JSON.stringify({ id, method, params }));
      }),
    close: () => socket.close(),
  };
}

const KEYS = {
  Escape: { code: 'Escape', windowsVirtualKeyCode: 27 },
  ArrowDown: { code: 'ArrowDown', windowsVirtualKeyCode: 40 },
};

class Window {
  static async open() {
    const base = `http://127.0.0.1:${PORT}`;
    const targets = await waitFor(async () => {
      const list = await (await fetch(`${base}/json/list`)).json();
      return list.find((t) => t.type === 'page' && t.url.includes('workbench'));
    }, 'the workbench page');
    const window = new Window(await connect(targets.webSocketDebuggerUrl));
    await window.setup();
    return window;
  }

  constructor(page) {
    this.page = page;
  }

  async setup() {
    // The window may sit behind other windows: let it believe it has focus so
    // VS Code and the webviews behave as if the user were typing into them.
    await this.page.send('Emulation.setFocusEmulationEnabled', { enabled: true });
    // Electron has no Browser.setWindowBounds: pin the viewport instead, which
    // also keeps the images independent of the screen size and scale.
    await this.page.send('Emulation.setDeviceMetricsOverride', {
      width: WIDTH,
      height: HEIGHT,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await sleep(500);
  }

  /** Evaluates `expression` in the workbench page and returns its value. */
  async evaluate(expression) {
    const { result, exceptionDetails } = await this.page.send('Runtime.evaluate', { expression, returnByValue: true });
    if (exceptionDetails) throw new Error(`evaluate: ${exceptionDetails.text}`);
    return result.value;
  }

  type(text) {
    return this.page.send('Input.insertText', { text });
  }

  async press(key) {
    const { code, windowsVirtualKeyCode } = KEYS[key];
    const event = { key, code, windowsVirtualKeyCode, nativeVirtualKeyCode: windowsVirtualKeyCode };
    await this.page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...event });
    await this.page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...event });
  }

  async capture(name) {
    // Let the last results paint.
    await sleep(800);
    // Crop the title bar: an Extension Development Host always says so in its title.
    const top = await this.evaluate(`document.querySelector('.part.titlebar')?.getBoundingClientRect().bottom ?? 0`);
    const { data } = await this.page.send('Page.captureScreenshot', {
      format: 'png',
      clip: { x: 0, y: top, width: WIDTH, height: HEIGHT - top, scale: 1 },
    });
    const png = Buffer.from(data, 'base64');
    const size = png.length;
    // Check before writing, so a rejected capture leaves the committed image alone.
    if (size < MIN_BYTES || size > MAX_BYTES) {
      throw new Error(`${name} is ${size} bytes, outside ${MIN_BYTES}..${MAX_BYTES}`);
    }
    writeFileSync(join(OUT_DIR, name), png);
    console.log(`  ${name} (${Math.round(size / 1024)} KB)`);
  }

  close() {
    this.page.close();
  }
}

/** Resolves with the first message `panel` posts that satisfies `test`. */
function nextPost(panel, test, what) {
  return new Promise((done, fail) => {
    const timer = setTimeout(() => (sub.dispose(), fail(new Error(`Timed out waiting for ${what}`))), 15_000);
    const sub = panel.onDidPost((message) => {
      if (!test(message)) return;
      clearTimeout(timer);
      sub.dispose();
      done(message);
    });
  });
}

function file(...parts) {
  return vscode.Uri.joinPath(vscode.workspace.workspaceFolders[0].uri, ...parts);
}

async function reveal(...parts) {
  await vscode.window.showTextDocument(file(...parts), { preview: false });
  await vscode.commands.executeCommand('intellijSearch.selectOpenedFile');
}

async function waitForIconTheme(window) {
  await waitFor(
    () => window.evaluate(`!!document.querySelector('style.contributedFileIconTheme')?.textContent.includes('java_dark')`),
    'the IntelliJ New UI icon theme',
  );
}

async function tidy() {
  await vscode.commands.executeCommand('workbench.action.closePanel');
  await vscode.commands.executeCommand('workbench.action.closeAuxiliaryBar');
  await vscode.commands.executeCommand('notifications.clearAll');
}

async function explorer(window) {
  await reveal('deploy', 'k8s', 'deployment.yaml');
  await reveal('web', 'src', 'StockTable.tsx');
  await reveal('src', 'main', 'resources', 'db', 'migration', 'V1__create_stock.sql');
  await reveal('src', 'main', 'java', 'com', 'example', 'inventory', 'InventoryService.java');
  await vscode.commands.executeCommand('workbench.action.closeOtherEditors');
  await tidy();
  await window.capture('explorer.png');
}

async function searchEverywhere(window, api) {
  await vscode.commands.executeCommand('intellijSearch.searchEverywhere');
  const panel = await waitFor(() => api.searchEverywhere(), 'the Search Everywhere panel');
  await nextPost(panel, (m) => m.type === 'results' && !m.indexing, 'the recent files');
  const results = nextPost(panel, (m) => m.type === 'results' && !m.indexing && m.items.length > 1, 'search results');
  await window.type('InvSer');
  await results;
  await window.capture('search-everywhere.png');
  await window.press('Escape');
  await waitFor(() => !api.searchEverywhere(), 'Search Everywhere to close');
}

async function findInFiles(window, api) {
  await vscode.commands.executeCommand('intellijSearch.findInFiles');
  const panel = await waitFor(() => api.findInFiles(), 'the Find in Files panel');
  await nextPost(panel, (m) => m.type === 'init', 'the Find in Files webview');
  await sleep(300);
  const results = nextPost(panel, (m) => m.type === 'results' && m.done && m.matchCount > 3, 'search results');
  await window.type('reserveStock');
  await results;
  const preview = nextPost(panel, (m) => m.type === 'preview', 'the preview');
  await window.press('ArrowDown');
  await window.press('ArrowDown');
  await preview;
  await window.capture('find-in-files.png');
  await window.press('Escape');
}

exports.run = async function run() {
  const extension = vscode.extensions.getExtension(EXTENSION_ID);
  const api = (await extension.activate()).__test;
  const window = await Window.open();
  try {
    await waitForIconTheme(window);
    await tidy();
    console.log(`Capturing into ${OUT_DIR}`);
    await explorer(window);
    await searchEverywhere(window, api);
    await findInFiles(window, api);
  } finally {
    window.close();
  }
};
